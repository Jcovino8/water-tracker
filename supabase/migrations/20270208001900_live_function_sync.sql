-- Issue 0080a: several functions were changed on production by migrations that had no file in the repo
-- (now recovered next to this file with their original versions). This file pins every function those
-- migrations touched to its exact live definition (pg_get_functiondef, captured 2026-12-29), so a fresh
-- replay of supabase/migrations ends at the production state even where older repo files redefine them.
-- _insertable_cols(regclass)
CREATE OR REPLACE FUNCTION public._insertable_cols(p_table regclass)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
    from pg_attribute a
   where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
$function$;

-- block_user(uuid)
CREATE OR REPLACE FUNCTION public.block_user(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null or p_user is null or p_user = auth.uid() then raise exception 'Invalid user'; end if;
  insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  delete from friendships where (requester_id = auth.uid() and addressee_id = p_user) or (requester_id = p_user and addressee_id = auth.uid());
end $function$;

-- challenges_filter()
CREATE OR REPLACE FUNCTION public.challenges_filter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin new.name := mask_objectionable(new.name); return new; end $function$;

-- demo_restore(boolean,interval)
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
$function$;

-- demo_snapshot(text)
CREATE OR REPLACE FUNCTION public.demo_snapshot(p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid; snap jsonb;
begin
  select id into uid from auth.users where email = lower(p_email);
  if uid is null then raise exception 'No user %', p_email; end if;
  snap := jsonb_build_object(
    'user', (select to_jsonb(u) from auth.users u where u.id = uid),
    'identities', coalesce((select jsonb_agg(to_jsonb(i)) from auth.identities i where i.user_id = uid), '[]'),
    'profile', (select to_jsonb(p) from profiles p where p.id = uid),
    'settings', (select to_jsonb(t) from tracker_settings t where t.id = uid),
    'bottles', coalesce((select jsonb_agg(to_jsonb(b)) from bottles b where b.user_id = uid), '[]'),
    'entries', coalesce((select jsonb_agg(to_jsonb(e)) from water_entries e where e.user_id = uid), '[]'),
    'additions', coalesce((select jsonb_agg(to_jsonb(a)) from water_entry_additions a where a.user_id = uid), '[]'),
    'coach', coalesce((select jsonb_agg(to_jsonb(c)) from coach_messages c where c.user_id = uid), '[]'),
    'friendships', coalesce((select jsonb_agg(to_jsonb(f)) from friendships f where uid in (f.requester_id, f.addressee_id)), '[]'),
    'owned_groups', coalesce((select jsonb_agg(to_jsonb(g)) from social_groups g where g.owner_id = uid), '[]'),
    'memberships', coalesce((select jsonb_agg(to_jsonb(m)) from social_group_members m
                              where m.user_id = uid or m.group_id in (select id from social_groups where owner_id = uid)), '[]'),
    'group_messages', coalesce((select jsonb_agg(to_jsonb(gm)) from group_messages gm where gm.user_id = uid), '[]'));
  insert into demo_fixtures (email, user_id, snapshot, taken_at, missing_since)
  values (lower(p_email), uid, snap, now(), null)
  on conflict (email) do update set user_id = excluded.user_id, snapshot = excluded.snapshot, taken_at = now(), missing_since = null;
  return jsonb_build_object('email', lower(p_email), 'entries', jsonb_array_length(snap->'entries'));
end;
$function$;

-- demo_topup()
CREATE OR REPLACE FUNCTION public.demo_topup()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u record; k int; base timestamptz; tz text := 'America/New_York';
begin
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
end $function$;

-- friend_relation(uuid,uuid)
CREATE OR REPLACE FUNCTION public.friend_relation(p_uid uuid, p_other uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case when f.status = 'accepted' then 'friend'
                when f.status = 'pending' and f.requester_id = p_uid then 'sent'
                when f.status = 'pending' then 'received' end
      from friendships f
     where (f.requester_id = p_uid and f.addressee_id = p_other) or (f.requester_id = p_other and f.addressee_id = p_uid)
     limit 1), 'none');
$function$;

-- friendships_block_guard()
CREATE OR REPLACE FUNCTION public.friendships_block_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if exists (select 1 from user_blocks where (blocker_id = new.requester_id and blocked_id = new.addressee_id) or (blocker_id = new.addressee_id and blocked_id = new.requester_id)) then
    raise exception 'You can''t add this person.';
  end if;
  return new;
end $function$;

-- get_incoming_request_count()
CREATE OR REPLACE FUNCTION public.get_incoming_request_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select ((select count(*) from friendships where addressee_id = auth.uid() and status = 'pending')
        + (select count(*) from group_invites where invitee_id = auth.uid() and status = 'pending'))::int;
$function$;

-- get_my_group_invites()
CREATE OR REPLACE FUNCTION public.get_my_group_invites()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'group_id', g.id, 'name', g.name, 'photo_url', g.photo_url,
    'member_count', (select count(*) from social_group_members m where m.group_id = g.id),
    'inviter', coalesce(nullif(p.display_name, ''), p.username, 'A friend'), 'inviter_avatar', p.avatar_url, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from group_invites i join social_groups g on g.id = i.group_id left join profiles p on p.id = i.inviter_id
  where i.invitee_id = auth.uid() and i.status = 'pending';
$function$;

-- get_my_groups()
CREATE OR REPLACE FUNCTION public.get_my_groups()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(x order by x->>'last_at' desc nulls last), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description, 'photo_url', g.photo_url, 'join_code', g.join_code,
      'is_owner', g.owner_id = auth.uid(),
      'member_count', (select count(*) from social_group_members x where x.group_id = g.id),
      'unread', (select count(*) from group_messages gm where gm.group_id = g.id and gm.created_at > m.last_read_at
                   and gm.user_id is distinct from auth.uid()
                   and not exists (select 1 from user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = gm.user_id)),
      'last_message', (select jsonb_build_object('body', gm.body, 'kind', gm.kind, 'name', p.display_name, 'is_me', gm.user_id = auth.uid())
                       from group_messages gm left join profiles p on p.id = gm.user_id
                       where gm.group_id = g.id
                         and not exists (select 1 from user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = gm.user_id)
                       order by gm.created_at desc limit 1),
      'last_at', coalesce((select max(gm.created_at) from group_messages gm where gm.group_id = g.id), g.created_at)
    ) as x
    from social_groups g join social_group_members m on m.group_id = g.id and m.user_id = auth.uid()
  ) s;
$function$;

-- group_goal_hit_post()
CREATE OR REPLACE FUNCTION public.group_goal_hit_post()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tz text := public.user_tz(new.user_id);
  v_day date := public.tally_day_in(new.created_at, v_tz);
  v_goal numeric;
  v_after numeric;
begin
  if v_day <> (now() at time zone v_tz)::date then return new; end if;
  if not exists (select 1 from social_group_members where user_id = new.user_id) then return new; end if;
  if not coalesce((select friends_can_view_summary from profiles where id = new.user_id), true) then return new; end if;
  select coalesce((select daily_goal_oz from tracker_settings where id = new.user_id), 128)
       + coalesce((select sum(oz) from daily_adjustments where user_id = new.user_id and local_day = v_day), 0)
    into v_goal;
  -- Total up to and including this entry (stable ordering, so multi-row inserts post only once).
  select coalesce(sum(amount_oz), 0) into v_after from water_entries
   where user_id = new.user_id and public.tally_day_in(created_at, v_tz) = v_day
     and (created_at < new.created_at or (created_at = new.created_at and id <= new.id));
  if v_after >= v_goal and v_after - new.amount_oz < v_goal then
    insert into group_messages (group_id, user_id, kind, body, meta)
    select m.group_id, new.user_id, 'system', 'hit their daily goal',
           jsonb_build_object('type', 'goal', 'oz', round(v_after), 'goal', round(v_goal), 'day', v_day)
    from social_group_members m
    where m.user_id = new.user_id
      and not exists (select 1 from group_messages gm where gm.group_id = m.group_id and gm.user_id = new.user_id
                        and gm.kind = 'system' and gm.meta->>'type' = 'goal' and gm.meta->>'day' = v_day::text);
  end if;
  return new;
end;
$function$;

-- group_messages_filter()
CREATE OR REPLACE FUNCTION public.group_messages_filter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin new.body := mask_objectionable(new.body); return new; end $function$;

-- handoff_owned_groups()
CREATE OR REPLACE FUNCTION public.handoff_owned_groups()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; heir uuid;
begin
  for g in select id from social_groups where owner_id = old.id loop
    select user_id into heir from social_group_members where group_id = g.id and user_id <> old.id order by created_at limit 1;
    if heir is not null then
      update social_groups set owner_id = heir where id = g.id;
      update social_group_members set role = 'owner' where group_id = g.id and user_id = heir;
    end if;
  end loop;
  return old;
end $function$;

-- has_objectionable(text)
CREATE OR REPLACE FUNCTION public.has_objectionable(t text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select t is not null and t ~* '(fuck|shit|cunt|nigg|faggot|whore|slut|asshole|bitch|pussy|tranny|kike|rapist|retard)';
$function$;

-- invite_to_group(uuid,uuid[])
CREATE OR REPLACE FUNCTION public.invite_to_group(p_group_id uuid, p_user_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); n int := 0; t uuid; v_owner uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re not in that group.');
  end if;
  if coalesce(array_length(p_user_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'Pick at least one friend.'); end if;
  if array_length(p_user_ids, 1) > 25 then return jsonb_build_object('ok', false, 'error', 'Invite up to 25 at a time.'); end if;
  if (select count(*) from group_invites where inviter_id = uid and created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little. Try again later.');
  end if;
  select owner_id into v_owner from social_groups where id = p_group_id;
  foreach t in array p_user_ids loop
    continue when t = uid;
    continue when exists (select 1 from social_group_members where group_id = p_group_id and user_id = t);
    continue when not exists (select 1 from friendships where status = 'accepted'
                               and ((requester_id = uid and addressee_id = t) or (requester_id = t and addressee_id = uid)));
    continue when uid <> v_owner and exists (select 1 from social_group_bans where group_id = p_group_id and user_id = t);
    continue when exists (select 1 from user_blocks where (blocker_id = v_owner and blocked_id = t) or (blocker_id = t and blocked_id = v_owner));
    insert into group_invites (group_id, inviter_id, invitee_id) values (p_group_id, uid, t)
    on conflict (group_id, invitee_id) where status = 'pending' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'invited', n);
end;
$function$;

-- mask_objectionable(text)
CREATE OR REPLACE FUNCTION public.mask_objectionable(t text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare w text; out text := t;
begin
  if t is null then return t; end if;
  -- Unambiguous stems: mask the whole word they start.
  foreach w in array array['fuck','shit','cunt','nigger','nigga','faggot','whore','slut','asshole','bitch','pussy','tranny','kike','motherfuck']
  loop out := regexp_replace(out, '(?i)\m' || w || '\w*', repeat('*', length(w)), 'g'); end loop;
  -- Ambiguous words: whole word plus known suffixes only (keeps spicy, Dickens, rapeseed, retardant).
  foreach w in array array['spics?','fags?','dick(s|head|heads)?','rap(e|es|ed|ist|ists)','retard(s|ed)?','chinks?']
  loop out := regexp_replace(out, '(?i)\m' || w || '\M', '****', 'g'); end loop;
  return out;
end $function$;

-- notify_group_invite()
CREATE OR REPLACE FUNCTION public.notify_group_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare nid uuid; who text; gname text;
begin
  if new.status <> 'pending' then return new; end if;
  if not exists (select 1 from push_subscriptions where user_id = new.invitee_id) then return new; end if;
  select coalesce(nullif(display_name, ''), username, 'A friend') into who from profiles where id = new.inviter_id;
  select name into gname from social_groups where id = new.group_id;
  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (new.invitee_id, 'group_invite', 'Group invite', format('%s invited you to join %s.', left(coalesce(who, 'A friend'), 40), left(coalesce(gname, 'a group'), 40)),
          '/social?tab=groups', (now() at time zone public.user_tz(new.invitee_id))::date, new.inviter_id)
  returning id into nid;
  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'group invite notification failed: %', sqlerrm;
  return new;
end;
$function$;

-- notify_new_report()
CREATE OR REPLACE FUNCTION public.notify_new_report()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mod uuid; nid uuid; secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  begin mod := (select value from app_secrets where key = 'moderator_user_id')::uuid; exception when others then mod := null; end;
  if mod is null then return new; end if;
  insert into coach_notifications (user_id, kind, title, body, url, local_day)
  values (mod, 'report', 'New report: ' || new.kind, left(new.reason || coalesce(' · ' || new.details, ''), 160), '/moderation', (now() at time zone public.user_tz(mod))::date)
  returning id into nid;
  perform net.http_post(url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type','application/json','x-coach-secret',secret),
    body := jsonb_build_object('action','notify','id',nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'report notification failed: %', sqlerrm; return new;
end $function$;

-- profiles_filter()
CREATE OR REPLACE FUNCTION public.profiles_filter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.display_name := mask_objectionable(new.display_name);
  new.bio := mask_objectionable(new.bio);
  if has_objectionable(new.username) then
    if tg_op = 'INSERT' then new.username := null;
    elsif new.username is distinct from old.username then raise exception 'Pick a different username.' using errcode = '22023';
    end if;
  end if;
  return new;
end $function$;

-- reset_habits_on_goal_change()
CREATE OR REPLACE FUNCTION public.reset_habits_on_goal_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.daily_goal_oz is distinct from old.daily_goal_oz then delete from habit_profiles where user_id = new.id; end if;
  return new;
end $function$;

-- respond_group_invite(uuid,boolean)
CREATE OR REPLACE FUNCTION public.respond_group_invite(p_invite_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); inv group_invites%rowtype; gname text; v_owner uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from group_invites where id = p_invite_id and invitee_id = uid and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'That invite is no longer available.'); end if;
  select name, owner_id into gname, v_owner from social_groups where id = inv.group_id;
  if p_accept then
    -- An invite from the owner lifts a removal; one from another member doesn't. Blocks always refuse.
    if inv.inviter_id = v_owner then delete from social_group_bans where group_id = inv.group_id and user_id = uid; end if;
    if public._group_join_refused(inv.group_id, uid) then
      update group_invites set status = 'declined', responded_at = now() where id = inv.id;
      return jsonb_build_object('ok', false, 'error', 'You can''t join this group.');
    end if;
  end if;
  update group_invites set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = inv.id;
  if p_accept then
    insert into social_group_members (group_id, user_id, role) values (inv.group_id, uid, 'member') on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true, 'group_id', inv.group_id, 'name', gname, 'accepted', p_accept);
end;
$function$;

-- search_people(text)
CREATE OR REPLACE FUNCTION public.search_people(p_q text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  uid uuid := auth.uid();
  q text := lower(trim(regexp_replace(coalesce(p_q, ''), '^@', '')));
  res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  q := left(q, 40);
  with my_friends as (
    select case when requester_id = uid then addressee_id else requester_id end as id
      from friendships where status = 'accepted' and (requester_id = uid or addressee_id = uid)
  ), my_groupmates as (
    select distinct m2.user_id as id, g.name
      from social_group_members m1 join social_group_members m2 on m2.group_id = m1.group_id and m2.user_id <> uid
      join social_groups g on g.id = m1.group_id
     where m1.user_id = uid
  ), cand as (
    select p.id, p.username, p.display_name, p.avatar_url,
           case when q = '' then 0
                when p.username = q then 100
                when p.username like q || '%' then 80
                when lower(p.display_name) like q || '%' or lower(p.display_name) like '% ' || q || '%' then 70
                when p.username like '%' || q || '%' or lower(p.display_name) like '%' || q || '%' then 55
                else 40 * greatest(coalesce(word_similarity(q, p.username), 0), word_similarity(q, lower(p.display_name))) end as score
      from profiles p
     where p.id <> uid
       and (q = '' and (p.id in (select id from my_groupmates)
                        or p.id in (select case when f.requester_id = mf.id then f.addressee_id else f.requester_id end
                                      from friendships f join my_friends mf on f.status = 'accepted' and (f.requester_id = mf.id or f.addressee_id = mf.id)))
            or length(q) >= 2 and (p.username like '%' || q || '%' or lower(p.display_name) like '%' || q || '%'
                                   or coalesce(word_similarity(q, p.username), 0) >= 0.4 or word_similarity(q, lower(p.display_name)) >= 0.4))
  ), ranked as (
    select c.*, public.friend_relation(uid, c.id) as relation,
           (select count(*) from friendships f join my_friends mf on (f.requester_id = mf.id and f.addressee_id = c.id) or (f.addressee_id = mf.id and f.requester_id = c.id)
             where f.status = 'accepted')::int as mutual,
           (select name from my_groupmates gm where gm.id = c.id limit 1) as group_name
      from cand c
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url,
                                               'relation', relation, 'mutual', mutual, 'group_name', group_name)
                            order by score + least(mutual, 5) * 3 + case when group_name is not null then 6 else 0 end desc, display_name), '[]'::jsonb)
    into res
    from (select * from ranked where q <> '' or relation = 'none'
          order by score + least(mutual, 5) * 3 + case when group_name is not null then 6 else 0 end desc, display_name limit 12) s;
  return res;
end;
$function$;

-- send_friend_request_to(uuid)
CREATE OR REPLACE FUNCTION public.send_friend_request_to(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  existing friendships%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_user is null or not exists (select 1 from profiles where id = p_user) then return jsonb_build_object('ok', false, 'error', 'That person can''t be found.'); end if;
  if p_user = uid then return jsonb_build_object('ok', false, 'error', 'That''s you.'); end if;
  if (select count(*) from friendships where requester_id = uid and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little. Try again later.');
  end if;
  select * into existing from friendships
   where (requester_id = uid and addressee_id = p_user) or (requester_id = p_user and addressee_id = uid) limit 1;
  if found then
    if existing.status = 'accepted' then return jsonb_build_object('ok', false, 'error', 'You''re already friends.');
    elsif existing.status = 'pending' and existing.addressee_id = uid then
      update friendships set status = 'accepted', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'accepted');
    elsif existing.status = 'pending' then return jsonb_build_object('ok', false, 'error', 'Request already sent.');
    else
      update friendships set requester_id = uid, addressee_id = p_user, status = 'pending', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'pending');
    end if;
  end if;
  insert into friendships (requester_id, addressee_id, status) values (uid, p_user, 'pending');
  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$function$;

-- social_groups_filter()
CREATE OR REPLACE FUNCTION public.social_groups_filter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin new.name := mask_objectionable(new.name); new.description := mask_objectionable(new.description); return new; end $function$;

-- unblock_user(uuid)
CREATE OR REPLACE FUNCTION public.unblock_user(p_user uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  delete from user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
$function$;
