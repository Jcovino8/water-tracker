-- 0095: NFC taps (log_nfc_tap, definer, called by the service role) skipped the daily cap and hourly limit,
-- because the guard exempted any caller without a user JWT. The insert guard now applies to every insert;
-- trusted bulk paths opt out per transaction with set_config('fathom.skip_cap','on',true).
-- demo_restore disables all user triggers while copying snapshots, so it is exempt already. It now keeps
-- the 0088 local_day trigger on (snapshot rows have no local_day, and the column is NOT NULL).
-- Bodies of demo_restore, demo_topup and log_nfc_tap copied from live with pg_get_functiondef.
CREATE OR REPLACE FUNCTION public.guard_water_entry_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_tz text; v_day date; v_total numeric; v_recent int;
begin
  if coalesce(current_setting('fathom.skip_cap', true), '') = 'on' then return new; end if;
  v_tz := public.user_tz(new.user_id);
  v_day := coalesce(new.local_day, public.tally_day_in(new.created_at, v_tz));
  -- Serialise per user so a burst of parallel inserts can't all slip under the cap.
  perform pg_advisory_xact_lock(hashtext('water_cap:' || new.user_id::text));
  select coalesce(sum(amount_oz), 0) into v_total from water_entries
   where user_id = new.user_id and local_day = v_day;
  if v_total + new.amount_oz > 400 then
    raise exception 'That''s more than a day''s worth. Check the amount.' using errcode = 'P0001';
  end if;
  select count(*) into v_recent from water_entries
   where user_id = new.user_id and created_at > now() - interval '1 hour' and created_at <= now() + interval '5 minutes';
  if v_recent >= 60 then
    raise exception 'That''s a lot of logs in an hour. Try again in a bit.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

-- demo_restore
CREATE OR REPLACE FUNCTION public.demo_restore(p_force boolean DEFAULT false, p_grace interval DEFAULT '02:00:00'::interval)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  f record; s jsonb; uid uuid; shift interval; restored uuid[] := '{}'; out jsonb := '[]';
  cols text;
begin
  -- Present again (or never gone): clear the marker.
  update demo_fixtures d set missing_since = null where missing_since is not null and exists (select 1 from auth.users u where u.id = d.user_id);

  for f in select * from demo_fixtures d where not exists (select 1 from auth.users u where u.id = d.user_id) loop
    if f.missing_since is null and not p_force then
      update demo_fixtures set missing_since = now() where email = f.email;
      continue;
    end if;
    if not p_force and f.missing_since > now() - p_grace then continue; end if;
    -- Someone else holds the email now: leave it alone.
    if exists (select 1 from auth.users where lower(email) = f.email) then continue; end if;

    s := f.snapshot; uid := f.user_id;
    shift := (date_trunc('day', now()) - date_trunc('day', f.taken_at));

    cols := public._insertable_cols('auth.users');
    execute format('insert into auth.users (%1$s) select %1$s from jsonb_populate_record(null::auth.users, $1)', cols) using s->'user';
    cols := public._insertable_cols('auth.identities');
    execute format('insert into auth.identities (%1$s) select %1$s from jsonb_populate_recordset(null::auth.identities, $1)', cols) using s->'identities';
    -- handle_new_user created a default profile + settings + bottle; overwrite with the snapshot.

    update profiles p set username = r.username, display_name = r.display_name, bio = r.bio,
           avatar_url = case when r.avatar_url is not null and exists (
                          select 1 from storage.objects o where o.bucket_id = 'avatars'
                             and r.avatar_url like '%/avatars/' || o.name) then r.avatar_url end,
           friends_can_view_summary = r.friends_can_view_summary, gender = r.gender,
           height_inches = r.height_inches, weight_lbs = r.weight_lbs, timezone = r.timezone,
           tour_completed_at = r.tour_completed_at, created_at = r.created_at, updated_at = now()
      from jsonb_populate_record(null::profiles, s->'profile') r where p.id = uid;

    if s->'settings' is not null and s->'settings' <> 'null'::jsonb then
      cols := public._insertable_cols('public.tracker_settings');
      delete from tracker_settings where id = uid;
      execute format('insert into tracker_settings (%1$s) select %1$s from jsonb_populate_record(null::tracker_settings, $1)', cols) using s->'settings';
    end if;

    delete from bottles where user_id = uid;
    cols := public._insertable_cols('public.bottles');
    execute format('insert into bottles (%1$s) select %1$s from jsonb_populate_recordset(null::bottles, $1)', cols) using s->'bottles';

    alter table water_entries disable trigger user;
    alter table water_entries enable trigger water_entries_aa_local_day;  -- snapshots predate local_day (0088)
    cols := public._insertable_cols('public.water_entries');
    execute format('insert into water_entries (%1$s) select %1$s from jsonb_populate_recordset(null::water_entries,
                      (select coalesce(jsonb_agg(x || jsonb_build_object(''created_at'', (x->>''created_at'')::timestamptz + $2)), ''[]'')
                         from jsonb_array_elements($1) x)) r
                    where r.created_at <= now() on conflict do nothing', cols)
      using s->'entries', shift;
    alter table water_entries enable trigger user;

    cols := public._insertable_cols('public.water_entry_additions');
    execute format('insert into water_entry_additions (%1$s) select %1$s from jsonb_populate_recordset(null::water_entry_additions, $1) a
                    where exists (select 1 from water_entries e where e.id = a.water_entry_id) on conflict do nothing', cols) using s->'additions';

    cols := public._insertable_cols('public.coach_messages');
    execute format('insert into coach_messages (%1$s) select %1$s from jsonb_populate_recordset(null::coach_messages, $1) on conflict do nothing', cols) using s->'coach';

    restored := restored || uid;
    update demo_fixtures set missing_since = null, restored_at = now() where email = f.email;
    out := out || to_jsonb(f.email);
  end loop;

  if cardinality(restored) = 0 then return jsonb_build_object('restored', out); end if;

  -- Relationships, after every missing account exists again.
  alter table social_group_members disable trigger user;
  alter table group_messages disable trigger user;
  for f in select * from demo_fixtures where user_id = any(restored) loop
    s := f.snapshot; uid := f.user_id;

    -- Friendships whose other side still exists and isn't blocked.
    insert into friendships (id, requester_id, addressee_id, status, created_at, updated_at)
    select r.id, r.requester_id, r.addressee_id, r.status, r.created_at, r.updated_at
      from jsonb_populate_recordset(null::friendships, s->'friendships') r
     where exists (select 1 from profiles where id = r.requester_id) and exists (select 1 from profiles where id = r.addressee_id)
       and not exists (select 1 from friendships x where (x.requester_id = r.requester_id and x.addressee_id = r.addressee_id)
                                                    or (x.requester_id = r.addressee_id and x.addressee_id = r.requester_id))
       and not exists (select 1 from user_blocks b where (b.blocker_id = r.requester_id and b.blocked_id = r.addressee_id)
                                                    or (b.blocker_id = r.addressee_id and b.blocked_id = r.requester_id))
    on conflict do nothing;

    -- Groups it owned: take ownership back if the group survived (handed off), else recreate it.
    update social_groups g set owner_id = uid from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r where g.id = r.id;
    cols := public._insertable_cols('public.social_groups');
    execute format('insert into social_groups (%1$s) select %1$s from jsonb_populate_recordset(null::social_groups, $1) on conflict do nothing', cols) using s->'owned_groups';
    update social_group_members m set role = 'member'
      from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r
     where m.group_id = r.id and m.user_id <> uid and m.role = 'owner';

    insert into social_group_members (id, group_id, user_id, role, created_at)
    select r.id, r.group_id, r.user_id, r.role, r.created_at
      from jsonb_populate_recordset(null::social_group_members, s->'memberships') r
     where exists (select 1 from social_groups g where g.id = r.group_id) and exists (select 1 from auth.users u where u.id = r.user_id)
    on conflict do nothing;
    update social_group_members m set role = 'owner'
      from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r where m.group_id = r.id and m.user_id = uid;

    cols := public._insertable_cols('public.group_messages');
    execute format('insert into group_messages (%1$s) select %1$s from jsonb_populate_recordset(null::group_messages, $1) r
                    where exists (select 1 from social_groups g where g.id = r.group_id) on conflict do nothing', cols) using s->'group_messages';
  end loop;
  alter table social_group_members enable trigger user;
  alter table group_messages enable trigger user;

  return jsonb_build_object('restored', out);
end;
$function$
;

-- demo_topup
CREATE OR REPLACE FUNCTION public.demo_topup()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u record; k int; base timestamptz; tz text := 'America/New_York';
begin
  perform set_config('fathom.skip_cap', 'on', true);
  base := (date_trunc('day', now() at time zone tz) - interval '1 day') at time zone tz;
  alter table public.water_entries disable trigger water_entries_time_guard;
  for u in select id from auth.users where email in ('appreview@fathom.app','sam.demo@fathom.app','priya.demo@fathom.app','marcus.demo@fathom.app') loop
    if not exists (select 1 from water_entries where user_id = u.id and created_at >= base and created_at < base + interval '1 day') then
      for k in 0..(3 + (extract(doy from base)::int + length(u.id::text)) % 2) loop
        insert into water_entries (user_id, amount_oz, volume_oz, source, bottle_name, drink_type, created_at)
        values (u.id, 24, 24, case when k % 2 = 0 then 'nfc' else 'manual' end, 'Everyday bottle', 'water', base + make_interval(hours => 8 + k * 3, mins => (k * 13) % 50));
      end loop;
    end if;
  end loop;
  alter table public.water_entries enable trigger water_entries_time_guard;
end $function$
;

-- log_nfc_tap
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

  begin
    insert into public.water_entries (user_id, amount_oz, source, bottle_name)
    values (tag.user_id,
            coalesce(tag.default_amount_oz, (select bottle_size_oz from public.tracker_settings where id = tag.user_id), 16),
            'nfc', tag.label)
    returning * into entry;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('status', case when sqlerrm ilike '%hour%' then 'rate' else 'cap' end);
  end;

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
$function$
;

