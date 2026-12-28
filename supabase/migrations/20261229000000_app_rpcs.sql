-- Server-side stats + social functions used by the redesigned app.
-- All functions act only on auth.uid(); social functions are SECURITY DEFINER
-- because RLS intentionally hides other users' rows from direct queries.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- helpers
create or replace function public.tally_day(ts timestamptz)
returns date language sql immutable as $$
  select (ts at time zone 'America/New_York')::date
$$;

create or replace function public.tally_today()
returns date language sql stable as $$
  select (now() at time zone 'America/New_York')::date
$$;

-- ---------------------------------------------------------------- stats
create or replace function public.get_hydration_overview(p_days int default 30)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_goal numeric;
  v_today date := public.tally_today();
  v_days int := greatest(1, least(coalesce(p_days, 30), 366));
  result jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = uid;
  v_goal := coalesce(v_goal, 128);

  with d as (
    select public.tally_day(created_at) as day, sum(amount_oz) as oz, count(*) as n
    from water_entries where user_id = uid group by 1
  ),
  g as (select day from d where oz >= v_goal),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp),
  series as (
    select s::date as day, coalesce(d.oz, 0) as oz, coalesce(d.n, 0) as n
    from generate_series(v_today - (v_days - 1), v_today, interval '1 day') s
    left join d on d.day = s::date
  )
  select jsonb_build_object(
    'today', v_today,
    'goal_oz', v_goal,
    'today_oz', coalesce((select round(oz, 1) from d where day = v_today), 0),
    'lifetime_oz', coalesce((select round(sum(oz), 1) from d), 0),
    'total_logs', coalesce((select sum(n) from d), 0),
    'nfc_logs', (select count(*) from water_entries where user_id = uid and source = 'nfc'),
    'active_days', (select count(*) from d),
    'goal_days', (select count(*) from g),
    'current_streak', coalesce((select len from runs where e >= v_today - 1 order by e desc limit 1), 0),
    'best_streak', coalesce((select max(len) from runs), 0),
    'best_day', (select jsonb_build_object('date', day, 'oz', round(oz, 1)) from d order by oz desc, day desc limit 1),
    'first_day', (select min(day) from d),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date', day, 'oz', round(oz, 1), 'logs', n) order by day) from series), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

-- ---------------------------------------------------------------- social
create unique index if not exists social_groups_join_code_key
  on public.social_groups (join_code) where join_code is not null;

create or replace function public.tally_join_code()
returns text language sql volatile set search_path = public, extensions as $$
  -- 8 chars from an unambiguous alphabet, cryptographically random
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 31) + 1, 1), '')
  from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i
$$;

create or replace function public.send_friend_request(p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  target uuid;
  existing friendships%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select id into target from profiles where username = lower(trim(p_username));
  if target is null then return jsonb_build_object('ok', false, 'error', 'No one with that username.'); end if;
  if target = uid then return jsonb_build_object('ok', false, 'error', 'That''s you.'); end if;

  select * into existing from friendships
   where (requester_id = uid and addressee_id = target) or (requester_id = target and addressee_id = uid)
   limit 1;

  if found then
    if existing.status = 'accepted' then
      return jsonb_build_object('ok', false, 'error', 'You''re already friends.');
    elsif existing.status = 'pending' and existing.addressee_id = uid then
      update friendships set status = 'accepted', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'accepted');
    elsif existing.status = 'pending' then
      return jsonb_build_object('ok', false, 'error', 'Request already sent.');
    else
      update friendships set requester_id = uid, addressee_id = target, status = 'pending', updated_at = now()
       where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'pending');
    end if;
  end if;

  insert into friendships (requester_id, addressee_id, status) values (uid, target, 'pending');
  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$$;

create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update friendships
     set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
   where id = p_request_id and addressee_id = auth.uid() and status = 'pending';
  return found;
end;
$$;

create or replace function public.remove_friendship(p_request_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from friendships
   where id = p_request_id and (requester_id = auth.uid() or addressee_id = auth.uid());
  return found;
end;
$$;

create or replace function public.create_social_group(p_name text, p_description text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g social_groups%rowtype;
  v_name text := left(trim(coalesce(p_name, '')), 40);
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if length(v_name) < 2 then return jsonb_build_object('ok', false, 'error', 'Name needs at least 2 characters.'); end if;
  if (select count(*) from social_groups where owner_id = uid) >= 20 then
    return jsonb_build_object('ok', false, 'error', 'You can own up to 20 groups.');
  end if;
  insert into social_groups (owner_id, name, description, join_code)
  values (uid, v_name, nullif(left(trim(coalesce(p_description, '')), 140), ''), public.tally_join_code())
  returning * into g;
  insert into social_group_members (group_id, user_id, role) values (g.id, uid, 'owner');
  return jsonb_build_object('ok', true, 'id', g.id, 'join_code', g.join_code);
end;
$$;

create or replace function public.join_social_group(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  gid uuid;
  gname text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select id, name into gid, gname from social_groups where join_code = upper(trim(p_code));
  if gid is null then return jsonb_build_object('ok', false, 'error', 'That code doesn''t match a group.'); end if;
  if exists (select 1 from social_group_members where group_id = gid and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re already in ' || gname || '.');
  end if;
  insert into social_group_members (group_id, user_id, role) values (gid, uid, 'member');
  return jsonb_build_object('ok', true, 'id', gid, 'name', gname);
end;
$$;

create or replace function public.leave_social_group(p_group_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if exists (select 1 from social_groups where id = p_group_id and owner_id = uid) then
    delete from social_groups where id = p_group_id;  -- owner leaving deletes the group
  else
    delete from social_group_members where group_id = p_group_id and user_id = uid;
  end if;
  return found;
end;
$$;

-- Everything the Crew tab needs in one call.
create or replace function public.get_crew(p_days int default 1, p_group_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_days int := greatest(1, least(coalesce(p_days, 1), 90));
  v_start date := public.tally_today() - (greatest(1, least(coalesce(p_days, 1), 90)) - 1);
  result jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_group_id is not null and not exists (
    select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;

  with friends as (
    select f.id as fid, case when f.requester_id = uid then f.addressee_id else f.requester_id end as user_id
    from friendships f where f.status = 'accepted' and uid in (f.requester_id, f.addressee_id)
  ),
  people as (
    select uid as user_id
    union
    select user_id from friends where p_group_id is null
    union
    select m.user_id from social_group_members m where m.group_id = p_group_id
  ),
  totals as (
    select e.user_id, sum(e.amount_oz) as oz
    from water_entries e join people p on p.user_id = e.user_id
    where public.tally_day(e.created_at) >= v_start group by 1
  ),
  board as (
    select pr.id, pr.username, pr.display_name, pr.avatar_url,
           (pr.id = uid) as is_me,
           (pr.id = uid or pr.friends_can_view_summary) as visible,
           coalesce(t.oz, 0) as oz,
           coalesce(ts.daily_goal_oz, 128) * v_days as goal
    from people p join profiles pr on pr.id = p.user_id
    left join totals t on t.user_id = p.user_id
    left join tracker_settings ts on ts.id = p.user_id
  )
  select jsonb_build_object(
    'days', v_days,
    'leaderboard', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url,
        'is_me', is_me,
        'oz', case when visible then round(oz, 1) end,
        'goal_oz', case when visible then goal end,
        'pct', case when visible then round(least(oz / nullif(goal, 0), 9.99) * 100) end)
        order by visible desc, oz / nullif(goal, 0) desc nulls last, oz desc) from board), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object(
        'friendship_id', f.fid, 'id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar_url', pr.avatar_url) order by pr.display_name)
        from friends f join profiles pr on pr.id = f.user_id), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object(
        'friendship_id', f.id, 'id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar_url', pr.avatar_url, 'created_at', f.created_at) order by f.created_at desc)
        from friendships f join profiles pr on pr.id = f.requester_id
        where f.addressee_id = uid and f.status = 'pending'), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object(
        'friendship_id', f.id, 'id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar_url', pr.avatar_url) order by f.created_at desc)
        from friendships f join profiles pr on pr.id = f.addressee_id
        where f.requester_id = uid and f.status = 'pending'), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'description', g.description, 'join_code', g.join_code,
        'is_owner', g.owner_id = uid,
        'member_count', (select count(*) from social_group_members x where x.group_id = g.id))
        order by g.name)
        from social_groups g join social_group_members m on m.group_id = g.id and m.user_id = uid), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.get_hydration_overview(int) from public, anon;
revoke all on function public.send_friend_request(text) from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.remove_friendship(uuid) from public, anon;
revoke all on function public.create_social_group(text, text) from public, anon;
revoke all on function public.join_social_group(text) from public, anon;
revoke all on function public.leave_social_group(uuid) from public, anon;
revoke all on function public.get_crew(int, uuid) from public, anon;
revoke all on function public.tally_join_code() from public, anon, authenticated;
grant execute on function public.get_hydration_overview(int) to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friendship(uuid) to authenticated;
grant execute on function public.create_social_group(text, text) to authenticated;
grant execute on function public.join_social_group(text) to authenticated;
grant execute on function public.leave_social_group(uuid) to authenticated;
grant execute on function public.get_crew(int, uuid) to authenticated;
