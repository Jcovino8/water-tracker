-- Issue 0006: App Review may really delete the shared demo account
-- (appreview@fathom.app) or a demo friend. Deletion stays real (login fails at
-- once, as Apple expects). An hourly job recreates any fixture account that has
-- been missing for 2+ hours from a snapshot: same user id, same password hash,
-- profile, settings, bottles, history (shifted to stay recent), coach chat,
-- friendships, group ownership/membership and group chat.

create table if not exists public.demo_fixtures (
  email text primary key,
  user_id uuid not null,
  snapshot jsonb not null,
  taken_at timestamptz not null default now(),
  missing_since timestamptz,
  restored_at timestamptz
);
alter table public.demo_fixtures enable row level security;
revoke all on public.demo_fixtures from public, anon, authenticated;

-- Non-generated column list of a table, for insert-from-json.
create or replace function public._insertable_cols(p_table regclass)
returns text language sql stable set search_path = public as $$
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
    from pg_attribute a
   where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
$$;

create or replace function public.demo_snapshot(p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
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
$$;

-- p_force: restore immediately (testing). p_grace: how long an account must be gone first.
create or replace function public.demo_restore(p_force boolean default false, p_grace interval default interval '2 hours')
returns jsonb language plpgsql security definer set search_path = public, auth as $$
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
$$;

revoke all on function public._insertable_cols(regclass) from public, anon, authenticated;
revoke all on function public.demo_snapshot(text) from public, anon, authenticated;
revoke all on function public.demo_restore(boolean, interval) from public, anon, authenticated;

select public.demo_snapshot(e) from unnest(array['appreview@fathom.app','sam.demo@fathom.app','priya.demo@fathom.app','marcus.demo@fathom.app']) e
 where exists (select 1 from auth.users where email = e);

select cron.schedule('demo-restore', '40 * * * *', 'select public.demo_restore()');
