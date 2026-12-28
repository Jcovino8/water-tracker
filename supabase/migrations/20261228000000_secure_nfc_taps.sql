-- Secure NFC taps: an NFC entry can only be created when a signed-in user taps
-- a tag that belongs to them, and only through log_nfc_tap (server-only).

alter table public.nfc_tags
  add column if not exists chip_uid text,
  add column if not exists sdm_enabled boolean not null default false,
  add column if not exists sdm_counter integer not null default -1,
  add column if not exists paired_at timestamptz;

create unique index if not exists nfc_tags_chip_uid_key
  on public.nfc_tags (chip_uid) where chip_uid is not null;

alter table public.nfc_tags
  drop constraint if exists nfc_tags_sdm_requires_uid,
  add constraint nfc_tags_sdm_requires_uid check (not sdm_enabled or chip_uid is not null);

-- Users may rename or deactivate their own tags, nothing else. Tag creation and
-- security fields (token, chip UID, counters) are server-only.
drop policy if exists nfc_tags_insert_own on public.nfc_tags;
drop policy if exists nfc_tags_delete_own on public.nfc_tags;
revoke insert, update, delete on public.nfc_tags from anon, authenticated;
grant update (label, is_active, updated_at) on public.nfc_tags to authenticated;

-- Scan events are an audit log written only by log_nfc_tap.
drop policy if exists nfc_scan_events_insert_own on public.nfc_scan_events;
drop policy if exists nfc_scan_events_update_own on public.nfc_scan_events;
drop policy if exists nfc_scan_events_delete_own on public.nfc_scan_events;
revoke insert, update, delete on public.nfc_scan_events from anon, authenticated;

alter table public.nfc_scan_events
  add column if not exists result text not null default 'logged';

-- Clients can no longer create or rewrite entries as source = 'nfc'.
drop policy if exists "Users can insert their own water entries" on public.water_entries;
drop policy if exists "Users can update their own water entries" on public.water_entries;
drop policy if exists water_entries_insert_own on public.water_entries;
drop policy if exists water_entries_update_own on public.water_entries;

create policy water_entries_insert_own on public.water_entries
  for insert to authenticated
  with check ((select auth.uid()) = user_id and source <> 'nfc');

create policy water_entries_update_own on public.water_entries
  for update to authenticated
  using ((select auth.uid()) = user_id and source <> 'nfc')
  with check ((select auth.uid()) = user_id and source <> 'nfc');

-- The single, atomic path for logging a tap.
create or replace function public.log_nfc_tap(
  p_user_id uuid,
  p_token_hash text,
  p_sdm_uid text default null,
  p_sdm_counter integer default null,
  p_cooldown_seconds integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  tag public.nfc_tags%rowtype;
  entry public.water_entries%rowtype;
  recent public.water_entries%rowtype;
begin
  if p_user_id is null or p_token_hash is null then
    return jsonb_build_object('status', 'bad_request');
  end if;

  -- Row lock serializes concurrent taps on the same tag.
  select * into tag from public.nfc_tags where token_hash = p_token_hash for update;

  if not found then
    return jsonb_build_object('status', 'unknown_tag');
  end if;

  if not tag.is_active then
    return jsonb_build_object('status', 'inactive');
  end if;

  if tag.user_id <> p_user_id then
    insert into public.nfc_scan_events (tag_id, user_id, idempotency_key, result, metadata)
    values (tag.id, p_user_id, gen_random_uuid()::text, 'not_owner', '{}'::jsonb);
    return jsonb_build_object('status', 'not_owner');
  end if;

  if tag.sdm_enabled then
    if p_sdm_uid is null or p_sdm_counter is null then
      insert into public.nfc_scan_events (tag_id, user_id, idempotency_key, result, metadata)
      values (tag.id, p_user_id, gen_random_uuid()::text, 'proof_missing', '{}'::jsonb);
      return jsonb_build_object('status', 'proof_required');
    end if;

    if upper(p_sdm_uid) <> upper(tag.chip_uid) then
      insert into public.nfc_scan_events (tag_id, user_id, idempotency_key, result, metadata)
      values (tag.id, p_user_id, gen_random_uuid()::text, 'chip_mismatch', jsonb_build_object('uid', p_sdm_uid));
      return jsonb_build_object('status', 'chip_mismatch');
    end if;

    if p_sdm_counter <= tag.sdm_counter then
      insert into public.nfc_scan_events (tag_id, user_id, idempotency_key, result, metadata)
      values (tag.id, p_user_id, gen_random_uuid()::text, 'replayed', jsonb_build_object('counter', p_sdm_counter));
      return jsonb_build_object('status', 'replayed');
    end if;

    update public.nfc_tags set sdm_counter = p_sdm_counter where id = tag.id;
  end if;

  -- One bottle refill per tap: ignore accidental double-reads.
  if tag.last_scanned_at is not null
     and tag.last_scanned_at > now() - make_interval(secs => greatest(p_cooldown_seconds, 0)) then
    select we.* into recent
    from public.nfc_scan_events se
    join public.water_entries we on we.id = se.created_entry_id
    where se.tag_id = tag.id and se.result = 'logged'
    order by se.scanned_at desc
    limit 1;

    return jsonb_build_object('status', 'duplicate', 'entry', to_jsonb(recent));
  end if;

  insert into public.water_entries (user_id, amount_oz, source, bottle_name)
  values (tag.user_id, tag.default_amount_oz, 'nfc', tag.label)
  returning * into entry;

  insert into public.nfc_scan_events (tag_id, user_id, idempotency_key, created_entry_id, result, metadata)
  values (
    tag.id,
    p_user_id,
    gen_random_uuid()::text,
    entry.id,
    'logged',
    case when p_sdm_counter is null then '{}'::jsonb else jsonb_build_object('counter', p_sdm_counter) end
  );

  update public.nfc_tags
  set last_scanned_at = now(), updated_at = now(), paired_at = coalesce(paired_at, now())
  where id = tag.id;

  return jsonb_build_object('status', 'logged', 'entry', to_jsonb(entry));
end;
$$;

-- Only the server (service role) may call it, after verifying the user's session.
revoke all on function public.log_nfc_tap(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.log_nfc_tap(uuid, text, text, integer, integer) to service_role;
