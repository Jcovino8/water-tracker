-- 0125: pct and today_pct use floor, so 100% means the goal is actually met (matches cheer_friend). Bodies copied live via pg_get_functiondef; only the pct expressions change.

CREATE OR REPLACE FUNCTION public.get_crew(p_days integer DEFAULT 1, p_group_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  people0 as (
    select uid as user_id
    union
    select user_id from friends where p_group_id is null
    union
    select m.user_id from social_group_members m where m.group_id = p_group_id
  ),
  -- Each person's own local today and window, so Crew matches Group and the entry filter can use the index.
  people as (
    select p0.user_id, z.tz, (now() at time zone z.tz)::date as p_today,
           (now() at time zone z.tz)::date - (v_days - 1) as p_start
    from people0 p0 cross join lateral (select public.user_tz(p0.user_id) as tz) z
  ),
  daily as (
    select p.user_id, e.local_day as day, sum(e.amount_oz) as oz
    from people p join water_entries e on e.user_id = p.user_id
     and e.created_at >= (p.p_start::timestamp at time zone p.tz) - interval '1 day' and e.local_day >= p.p_start
    group by 1, 2
  ),
  -- Ranking counts each day only up to that day's goal, so drinking past the goal never wins (0078).
  totals as (
    select dl.user_id, sum(dl.oz) as oz,
           sum(least(dl.oz, public.goal_on(dl.user_id, dl.day, coalesce(ts.daily_goal_oz, 128))
             + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = dl.user_id and a.local_day = dl.day), 0))) as oz_c
    from daily dl left join tracker_settings ts on ts.id = dl.user_id
    group by 1
  ),
  board as (
    select pr.id, pr.username, pr.display_name, pr.avatar_url,
           (pr.id = uid) as is_me,
           (pr.id = uid or pr.friends_can_view_summary) as visible,
           coalesce(t.oz, 0) as oz, coalesce(t.oz_c, 0) as oz_c,
           (select sum(public.goal_on(p.user_id, s::date, coalesce(ts.daily_goal_oz, 128))) from generate_series(p.p_start, p.p_today, interval '1 day') s)
             + coalesce((select sum(a.oz) from daily_adjustments a
                          where a.user_id = p.user_id and a.local_day between p.p_start and p.p_today), 0) as goal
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
        'pct', case when visible then floor(least(oz_c / nullif(goal, 0), 1) * 100) end)
        order by visible desc, case when visible then oz_c / nullif(goal, 0) end desc nulls last, case when visible then oz_c end desc nulls last, display_name) from board), '[]'::jsonb),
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
$function$;

CREATE OR REPLACE FUNCTION public.get_group(p_group_id uuid, p_period text DEFAULT 'week'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  v_today date := public.tally_today();
  v_period text := case when p_period in ('today', 'week', 'month') then p_period else 'week' end;
  v_start date;
  res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  v_start := case v_period when 'today' then v_today
                           when 'week' then date_trunc('week', v_today)::date
                           else date_trunc('month', v_today)::date end;

  with mem0 as (
    select m.user_id, m.role, m.created_at as joined_at, public.user_tz(m.user_id) as tz
    from social_group_members m where m.group_id = p_group_id
  ),
  -- Each member's period is measured on their own calendar (their today, their week or month).
  mem as (
    select mem0.*, t.m_today,
           case v_period when 'today' then t.m_today
                         when 'week' then date_trunc('week', t.m_today)::date
                         else date_trunc('month', t.m_today)::date end as m_start
    from mem0 cross join lateral (select (now() at time zone mem0.tz)::date as m_today) t
  ),
  days as (select s::date as day from generate_series(v_start, v_today, interval '1 day') s),
  daily as (
    select mem.user_id, e.local_day as day, sum(e.amount_oz) as oz
    from mem join water_entries e on e.user_id = mem.user_id
     and e.created_at >= (mem.m_start::timestamp at time zone mem.tz) - interval '1 day' and e.local_day >= mem.m_start
    group by 1, 2
  ),
  goals as (
    select mem.user_id, d.day, mem.m_today,
           public.goal_on(mem.user_id, d.day, coalesce(ts.daily_goal_oz, 128)) + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = mem.user_id and a.local_day = d.day), 0) as goal,
           coalesce(dl.oz, 0) as oz
    from mem cross join lateral (select s::date as day from generate_series(mem.m_start, mem.m_today, interval '1 day') s) d
    left join tracker_settings ts on ts.id = mem.user_id
    left join daily dl on dl.user_id = mem.user_id and dl.day = d.day
  ),
  agg as (
    select user_id, sum(oz) as oz, sum(least(oz, goal)) as oz_c, sum(goal) as goal, count(*) filter (where oz >= goal) as goal_days,
           max(oz) filter (where day = m_today) as today_oz, max(goal) filter (where day = m_today) as today_goal
    from goals group by user_id
  ),
  board as (
    select pr.id, pr.username, pr.display_name, pr.avatar_url, mem.role, mem.joined_at,
           (pr.id = uid) as is_me, (pr.id = uid or pr.friends_can_view_summary) as visible,
           a.oz, a.oz_c, a.goal, a.goal_days, a.today_oz, a.today_goal
    from mem join profiles pr on pr.id = mem.user_id left join agg a on a.user_id = mem.user_id
  )
  select jsonb_build_object(
    'group', (select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'photo_url', g.photo_url,
                'join_code', g.join_code, 'is_owner', g.owner_id = uid, 'created_at', g.created_at,
                'member_count', (select count(*) from mem))
              from social_groups g where g.id = p_group_id),
    'period', v_period, 'start', v_start, 'today', v_today, 'days', (select count(*) from days),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url,
        'role', role, 'is_me', is_me, 'visible', visible,
        'oz', case when visible then round(coalesce(oz, 0), 1) end,
        'goal_oz', case when visible then round(goal) end,
        'pct', case when visible then floor(least(coalesce(oz_c, 0) / nullif(goal, 0), 1) * 100) end,
        'goal_days', case when visible then goal_days end,
        'today_pct', case when visible then floor(least(coalesce(today_oz, 0) / nullif(today_goal, 0), 1) * 100) end)
        order by visible desc, case when visible then coalesce(oz_c, 0) / nullif(goal, 0) end desc nulls last, case when visible then oz_c end desc nulls last, display_name) from board), '[]'::jsonb)
  ) into res;
  return res;
end;
$function$;

