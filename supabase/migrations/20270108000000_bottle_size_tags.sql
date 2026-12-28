-- The product is a Tally NFC tag on your bottle: a tap logs your bottle size.
-- Bottle size is set at sign-up and editable any time; tags follow it unless given an explicit override.

alter table public.nfc_tags alter column default_amount_oz drop not null;
alter table public.nfc_tags alter column default_amount_oz drop default;
update public.nfc_tags set default_amount_oz = null; -- follow each owner's bottle size from now on

CREATE OR REPLACE FUNCTION public.log_nfc_tap(p_user_id uuid, p_token_hash text, p_sdm_uid text DEFAULT NULL::text, p_sdm_counter integer DEFAULT NULL::integer, p_cooldown_seconds integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  values (tag.user_id,
          coalesce(tag.default_amount_oz, (select bottle_size_oz from public.tracker_settings where id = tag.user_id), 16),
          'nfc', tag.label)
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
$function$;

-- Sign-up: save the bottle size the user entered (4-128 oz), so their first tap logs the right amount.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  new_username text := lower(nullif(trim(meta->>'username'), ''));
  new_display_name text := nullif(trim(coalesce(meta->>'display_name', meta->>'full_name', '')), '');
  new_gender text := meta->>'gender';
  new_height numeric;
  new_weight numeric;
  new_bottle numeric;
begin
  if new_username is not null and (
    new_username !~ '^[a-z0-9_]{3,24}$'
    or exists (select 1 from public.profiles where username = new_username)
  ) then
    new_username := null;
  end if;

  if new_gender is null or new_gender not in ('male', 'female', 'nonbinary', 'prefer_not_to_say') then
    new_gender := null;
  end if;

  begin
    new_height := (meta->>'height_inches')::numeric;
    if new_height not between 36 and 107 then new_height := null; end if;
  exception when others then new_height := null;
  end;

  begin
    new_weight := (meta->>'weight_lbs')::numeric;
    if new_weight not between 60 and 700 then new_weight := null; end if;
  exception when others then new_weight := null;
  end;

  begin
    new_bottle := round((meta->>'bottle_size_oz')::numeric);
    if new_bottle not between 4 and 128 then new_bottle := null; end if;
  exception when others then new_bottle := null;
  end;

  begin
    insert into public.profiles (id, username, display_name, gender, height_inches, weight_lbs)
    values (new.id, new_username, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, display_name, gender, height_inches, weight_lbs)
    values (new.id, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
    on conflict (id) do nothing;
  end;

  insert into public.tracker_settings (id) values (new.id) on conflict (id) do nothing;
  if new_bottle is not null then
    update public.tracker_settings set bottle_size_oz = new_bottle where id = new.id;
  end if;

  return new;
end;
$function$;
