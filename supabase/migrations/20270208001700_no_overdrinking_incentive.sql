-- Issue 0078 (Guideline 1.4.1/1.4.3): leaderboards and pushes must not reward drinking past your goal.
-- 1. get_crew, get_group and get_challenges ('oz' metric) count each day only up to that day's goal for rank and pct
--    (pct max 100). Raw oz is still returned as a total.
-- 2. claim_weekly_reset_notifications: neutral copy, no late-night volume calls to action.
-- 3. coach_claim_notifications streak push: volume text only when the gap is at most one bottle (24 oz cap).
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
    select p.user_id, public.tally_day_in(e.created_at, p.tz) as day, sum(e.amount_oz) as oz
    from people p join water_entries e on e.user_id = p.user_id
     and e.created_at >= (p.p_start::timestamp at time zone p.tz)
    group by 1, 2
  ),
  -- Ranking counts each day only up to that day's goal, so drinking past the goal never wins (0078).
  totals as (
    select dl.user_id, sum(dl.oz) as oz,
           sum(least(dl.oz, coalesce(ts.daily_goal_oz, 128)
             + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = dl.user_id and a.local_day = dl.day), 0))) as oz_c
    from daily dl left join tracker_settings ts on ts.id = dl.user_id
    group by 1
  ),
  board as (
    select pr.id, pr.username, pr.display_name, pr.avatar_url,
           (pr.id = uid) as is_me,
           (pr.id = uid or pr.friends_can_view_summary) as visible,
           coalesce(t.oz, 0) as oz, coalesce(t.oz_c, 0) as oz_c,
           coalesce(ts.daily_goal_oz, 128) * v_days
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
        'pct', case when visible then round(least(oz_c / nullif(goal, 0), 1) * 100) end)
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
$function$
;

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
    select mem.user_id, public.tally_day_in(e.created_at, mem.tz) as day, sum(e.amount_oz) as oz
    from mem join water_entries e on e.user_id = mem.user_id
     and e.created_at >= (mem.m_start::timestamp at time zone mem.tz)
    group by 1, 2
  ),
  goals as (
    select mem.user_id, d.day, mem.m_today,
           coalesce(ts.daily_goal_oz, 128) + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = mem.user_id and a.local_day = d.day), 0) as goal,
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
        'pct', case when visible then round(least(coalesce(oz_c, 0) / nullif(goal, 0), 1) * 100) end,
        'goal_days', case when visible then goal_days end,
        'today_pct', case when visible then round(least(coalesce(today_oz, 0) / nullif(today_goal, 0), 1) * 100) end)
        order by visible desc, case when visible then coalesce(oz_c, 0) / nullif(goal, 0) end desc nulls last, case when visible then oz_c end desc nulls last, display_name) from board), '[]'::jsonb)
  ) into res;
  return res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_challenges()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  with mine as (
    select c.*, m.status as my_status from challenges c
    join challenge_members m on m.challenge_id = c.id and m.user_id = uid
    where c.ends_at > now() - interval '7 days' and m.status <> 'declined'
  ),
  scores as (
    select mi.id as cid, cm.user_id, cm.status,
      case when mi.metric = 'oz' then
        -- Each day counts only up to that day's goal, so out-drinking the goal can't win (0078).
        coalesce((select sum(least(x.oz, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128)
                        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0)))
                  from (select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      else
        (select count(*) from (
           select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
           from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
           group by 1) x
         where x.oz >= coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128)
                      + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0))
      end as score
    from mine mi join challenge_members cm on cm.challenge_id = mi.id and cm.status <> 'declined'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', mi.id, 'name', mi.name, 'metric', mi.metric, 'starts_at', mi.starts_at, 'ends_at', mi.ends_at,
    'is_creator', mi.creator_id = uid, 'my_status', mi.my_status, 'finished', mi.ends_at <= now(),
    'creator_name', (select display_name from profiles where id = mi.creator_id),
    'standings', (select jsonb_agg(jsonb_build_object(
        'id', s.user_id, 'display_name', p.display_name, 'username', p.username, 'avatar_url', p.avatar_url,
        'is_me', s.user_id = uid, 'status', s.status, 'score', case when s.status = 'joined' then round(s.score, 1) end)
        order by (s.status = 'joined') desc, s.score desc, p.display_name)
      from scores s join profiles p on p.id = s.user_id where s.cid = mi.id)
  ) order by mi.ends_at <= now(), mi.ends_at), '[]'::jsonb) into res
  from mine mi;
  return res;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_weekly_reset_notifications()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  r record; g record; d jsonb; ranked jsonb; me int; n int; gap numeric;
  best_rank int; best_name text; best_id uuid; best_gap numeric; best_n int;
  ti text; bo text;
begin
  for r in
    select cs.user_id as uid, cs.quiet_start, cs.quiet_end, n.nl
      from coach_settings cs
      cross join lateral (select (now() at time zone public.user_tz(cs.user_id)) as nl) n
     where cs.enabled
       and extract(isodow from n.nl) = 7 and n.nl::time >= '18:00' and n.nl::time < '21:00'
       and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
       and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind = 'weekly_reset' and cn.local_day = n.nl::date)
  loop
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    best_rank := null;
    -- Evaluate leaderboards as this user so privacy and ranking rules are identical to the app.
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    for g in
      select m.group_id from social_group_members m
       where m.user_id = r.uid and (select count(*) from social_group_members x where x.group_id = m.group_id) >= 2
    loop
      d := public.get_group(g.group_id, 'week');
      continue when d is null or d->'members' is null;
      select coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into ranked
        from jsonb_array_elements(d->'members') with ordinality as t(e, ord) where (e->>'visible')::boolean;
      n := jsonb_array_length(ranked);
      continue when n < 2;
      select ord::int into me from jsonb_array_elements(ranked) with ordinality as t(e, ord) where (e->>'is_me')::boolean;
      continue when me is null;
      gap := case when me = 1 then coalesce((ranked->0->>'pct')::numeric, 0) - coalesce((ranked->1->>'pct')::numeric, 0)
                  else coalesce((ranked->(me - 2)->>'pct')::numeric, 0) - coalesce((ranked->(me - 1)->>'pct')::numeric, 0) end;
      -- Prefer the group where you're closest to moving up (or defending first).
      if best_rank is null or me < best_rank or (me = best_rank and gap < best_gap) then
        best_rank := me; best_name := d->'group'->>'name'; best_id := g.group_id; best_gap := gap; best_n := n;
      end if;
    end loop;
    perform set_config('request.jwt.claims', '', true);
    continue when best_rank is null;

    if best_rank = 1 then
      ti := format('You''re #1 in %s', left(best_name, 40));
      bo := 'Leaderboards reset at midnight. Nice week.';
    elsif best_rank <= 3 then
      ti := format('#%s in %s', best_rank, left(best_name, 40));
      bo := format('You''re #%s in %s. The leaderboard resets at midnight.', best_rank, left(best_name, 40));
    else
      ti := 'Leaderboards reset at midnight';
      bo := 'Leaderboards reset at midnight. A fresh week starts tomorrow.';
    end if;

    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'weekly_reset', ti, bo, '/groups/' || best_id, r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/groups/' || best_id; tag := 'tally-weekly-reset';
    return next;
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.coach_claim_notifications(p_force_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  t time;
  now_min int;
  today date;
  r record;
  k text; ti text; bo text; u text;
begin
  for r in
    select cs.user_id as uid, cs.max_per_day, cs.quiet_start, cs.quiet_end,
           coalesce(ts.daily_goal_oz, 128) + coalesce((select sum(da.oz) from daily_adjustments da where da.user_id = cs.user_id and da.local_day = n.nl::date), 0) as goal,
           n.nl as now_local, coalesce(ts.bottle_size_oz, 25) as bottle,
           coalesce(ts.wake_time, '07:00') as wake, coalesce(ts.sleep_time, '23:00') as sleep,
           coalesce(pr.display_name, 'there') as name,
           hp.profile as hp,
           coalesce((select sum(amount_oz) from water_entries we where we.user_id = cs.user_id
                     and we.created_at >= ((n.nl::date)::timestamp at time zone z.tz)), 0) as today_oz,
           (select max(created_at) from water_entries we where we.user_id = cs.user_id) as last_drink,
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message')) as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message')) as last_sent,
           (select array_agg(kind) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date) as kinds
    from coach_settings cs
    cross join lateral (select public.user_tz(cs.user_id) as tz) z
    cross join lateral (select (now() at time zone z.tz) as nl) n
    left join tracker_settings ts on ts.id = cs.user_id
    left join profiles pr on pr.id = cs.user_id
    left join habit_profiles hp on hp.user_id = cs.user_id
    where (p_force_user is null and cs.enabled or cs.user_id = p_force_user)
      and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
  loop
    k := null;
    t := r.now_local::time;
    now_min := extract(hour from r.now_local) * 60 + extract(minute from r.now_local);
    today := r.now_local::date;
    if p_force_user is not null then
      k := 'test'; ti := 'Coach reminders are on';
      bo := 'This is what a nudge looks like. You''ll only hear from me when it actually helps.'; u := '/';
    else
      -- Global guards: quiet hours, awake window, daily cap, 90-minute spacing.
      continue when coach_in_window(t, r.quiet_start, r.quiet_end);
      continue when not coach_in_window(t, r.wake, (r.sleep - interval '30 minutes')::time);
      continue when r.sent_today >= r.max_per_day;
      continue when r.last_sent is not null and r.last_sent > now() - interval '90 minutes';
      -- After midnight but before wake (a late bedtime), today's totals, kinds and cap have already rolled over
      -- to the new calendar day, so any nudge would be wrong ("Did you forget to log today?"). Stay quiet.
      continue when (extract(hour from t) * 60 + extract(minute from t))::int
                    < (extract(hour from r.wake) * 60 + extract(minute from r.wake))::int;

      declare
        expected numeric := r.goal * coach_expected_fraction(now_min, r.wake, r.sleep);
        deficit numeric := expected - r.today_oz;
        since_drink interval := now() - coalesce(r.last_drink, now() - interval '1 day');
        streak int := coalesce((public.get_hydration_overview_for(r.uid)->>'current_streak')::int, 0);
        slump int := (r.hp->>'slump_start_hour')::int;
        kinds text[] := coalesce(r.kinds, '{}');
        wake_min int := extract(hour from r.wake) * 60 + extract(minute from r.wake);
        sleep_min int := extract(hour from r.sleep) * 60 + extract(minute from r.sleep);
        day_min int := now_min; -- minutes since wake-day midnight; runs past 1440 after midnight
      begin
        -- Bedtimes after midnight (e.g. 00:30): put bed and "now" on the same wake-day clock, as coach_expected_fraction does.
        if sleep_min <= wake_min then sleep_min := sleep_min + 1440; end if;
        if now_min < wake_min then day_min := now_min + 1440; end if;
        if r.today_oz >= r.goal then
          if not 'goal_hit' = any(kinds) and r.last_drink > now() - interval '45 minutes' then
            k := 'goal_hit'; ti := 'Goal crushed';
            bo := format('%s oz today. %s', round(r.today_oz),
                  case when streak >= 2 then format('That''s %s days in a row.', streak) else 'Nice work.' end);
            u := '/';
          end if;
        elsif r.today_oz = 0 and now_min >= wake_min + 75 and not 'kickoff' = any(kinds) then
          k := 'kickoff'; ti := 'Start strong';
          bo := 'Nothing logged yet today. A glass now sets the tone for the whole day.'; u := '/';
        elsif slump is not null and extract(hour from t)::int = slump and deficit > 0 and not 'slump' = any(kinds) then
          k := 'slump'; ti := 'Your dry spell is starting';
          bo := format('You usually go quiet from %s. Finish your bottle before it hits.', to_char(make_time(slump, 0, 0), 'FMHH12 AM'));
          u := '/';
        elsif day_min >= sleep_min - 150 and r.today_oz < r.goal * 0.35 and not 'fill_in' = any(kinds)
              and exists (select 1 from water_entries we where we.user_id = r.uid and we.created_at < now() - interval '2 days') then
          k := 'fill_in';
          ti := case when r.today_oz = 0 then 'Did you forget to log today?' else format('Only %s oz logged today', round(r.today_oz)) end;
          bo := 'Tell the coach roughly what you drank and it''ll fill in your day for you.';
          u := '/coach?fill=today';
        elsif streak >= 2 and day_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          -- Near bedtime, only suggest volume when one small bottle closes the gap (0078).
          if r.goal - r.today_oz <= least(r.bottle, 24) then
            k := 'streak'; ti := format('Keep your %s-day streak', streak);
            bo := format('%s oz to go before bed. One more bottle gets you there.', round(r.goal - r.today_oz));
          else
            k := 'streak'; ti := format('Your %s-day streak', streak);
            bo := 'Log what you''ve had today. If you''re short, tomorrow''s a fresh start.';
          end if;
          u := '/';
        elsif deficit >= r.bottle and since_drink > interval '90 minutes' and coalesce(array_length(array_positions(kinds, 'behind'), 1), 0) < 2 then
          k := 'behind'; ti := format('%s oz behind pace', round(deficit));
          bo := format('It''s been %s since your last drink. Time for a refill.',
                case when since_drink > interval '20 hours' then 'a while'
                     when since_drink >= interval '2 hours' then extract(hour from since_drink)::int || ' hours'
                     else '90 minutes' end);
          u := '/';
        end if;
      end;
    end if;

    if k is not null then
      insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, k, ti, bo, u, today);
      user_id := r.uid; title := ti; body := bo; url := u; tag := 'tally-' || k;
      return next;
    end if;
  end loop;
end;
$function$
;
