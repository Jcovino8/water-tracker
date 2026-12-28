-- 1) Per-user time zones (replaces Eastern-only day boundaries)
-- 2) Smart daily goal: per-day adjustments for heat, workouts and alcohol

-- ---------------------------------------------------------------- time zones
alter table public.profiles add column if not exists timezone text not null default 'America/New_York'
  check (length(timezone) between 1 and 64);

create or replace function public.user_tz(p_uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select p.timezone from profiles p where p.id = p_uid
                   and exists (select 1 from pg_timezone_names z where z.name = p.timezone)), 'America/New_York')
$$;

create or replace function public.set_my_timezone(p_tz text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_tz) then return false; end if;
  update profiles set timezone = p_tz where id = auth.uid() and timezone is distinct from p_tz;
  return true;
end;
$$;
revoke all on function public.set_my_timezone(text) from public, anon;
grant execute on function public.set_my_timezone(text) to authenticated;

-- Viewer-relative helpers (used by RPCs called with a user session).
create or replace function public.tally_today()
returns date language sql stable as $$ select (now() at time zone public.user_tz(auth.uid()))::date $$;
create or replace function public.tally_day(ts timestamptz)
returns date language sql stable as $$ select (ts at time zone public.user_tz(auth.uid()))::date $$;
-- Explicit-zone helpers (used by server jobs with no session).
create or replace function public.tally_day_in(ts timestamptz, tz text)
returns date language sql immutable as $$ select (ts at time zone tz)::date $$;

-- ---------------------------------------------------------------- adjustments
create table if not exists public.daily_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_day date not null,
  kind text not null check (kind in ('heat', 'workout', 'alcohol')),
  oz numeric not null check (oz between 0 and 64),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists daily_adjustments_user_day_idx on public.daily_adjustments (user_id, local_day);
-- One heat adjustment per day (refreshed in place).
create unique index if not exists daily_adjustments_heat_once on public.daily_adjustments (user_id, local_day) where kind = 'heat';
alter table public.daily_adjustments enable row level security;
drop policy if exists daily_adjustments_own on public.daily_adjustments;
create policy daily_adjustments_own on public.daily_adjustments
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Validated writes. Amounts are computed server-side so the client can't inflate them.
create or replace function public.add_goal_adjustment(p_kind text, p_value numeric, p_detail jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := public.tally_today();
  v_oz numeric;
  v_detail jsonb := coalesce(p_detail, '{}'::jsonb);
  row_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind = 'heat' then
    -- p_value = forecast high in °F. +8 oz at 80°F+, +16 at 90°F+, +24 at 100°F+.
    v_oz := case when p_value >= 100 then 24 when p_value >= 90 then 16 when p_value >= 80 then 8 else 0 end;
    v_detail := jsonb_build_object('high_f', round(p_value));
    insert into daily_adjustments (user_id, local_day, kind, oz, detail) values (uid, d, 'heat', v_oz, v_detail)
    on conflict (user_id, local_day) where kind = 'heat' do update set oz = excluded.oz, detail = excluded.detail, created_at = now()
    returning id into row_id;
  elsif p_kind = 'workout' then
    -- p_value = minutes; intensity light/moderate/hard -> 8/12/16 oz per 30 min (ACSM range 0.4-0.8 L/h).
    if p_value is null or p_value < 5 or p_value > 300 then return jsonb_build_object('ok', false, 'error', 'Enter 5 to 300 minutes.'); end if;
    v_oz := round(p_value / 30.0 * case v_detail->>'intensity' when 'light' then 8 when 'hard' then 16 else 12 end);
    v_oz := least(v_oz, 64);
    v_detail := jsonb_build_object('minutes', round(p_value), 'intensity', coalesce(nullif(v_detail->>'intensity', ''), 'moderate'),
                                   'activity', left(coalesce(v_detail->>'activity', 'Workout'), 40));
    if (select count(*) from daily_adjustments where user_id = uid and local_day = d and kind = 'workout') >= 6 then
      return jsonb_build_object('ok', false, 'error', 'That''s a lot of workouts for one day.');
    end if;
    insert into daily_adjustments (user_id, local_day, kind, oz, detail) values (uid, d, 'workout', v_oz, v_detail) returning id into row_id;
  elsif p_kind = 'alcohol' then
    -- p_value = number of drinks; +8 oz water each.
    if p_value is null or p_value < 1 or p_value > 6 then return jsonb_build_object('ok', false, 'error', 'Log 1 to 6 drinks at a time.'); end if;
    v_oz := round(p_value) * 8;
    v_detail := jsonb_build_object('drinks', round(p_value));
    insert into daily_adjustments (user_id, local_day, kind, oz, detail) values (uid, d, 'alcohol', v_oz, v_detail) returning id into row_id;
  else
    return jsonb_build_object('ok', false, 'error', 'Unknown adjustment.');
  end if;
  return jsonb_build_object('ok', true, 'id', row_id, 'oz', v_oz);
end;
$$;
revoke all on function public.add_goal_adjustment(text, numeric, jsonb) from public, anon;
grant execute on function public.add_goal_adjustment(text, numeric, jsonb) to authenticated;
-- Clients may read/delete their adjustments but only insert through the RPC.
revoke insert, update on public.daily_adjustments from authenticated;

-- ---------------------------------------------------------------- overview (tz + per-day goals)
create or replace function public.get_hydration_overview(p_days int default 30)
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_tz text;
  v_goal numeric;
  v_today date;
  v_days int := greatest(1, least(coalesce(p_days, 30), 366));
  result jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v_tz := public.user_tz(uid);
  v_today := (now() at time zone v_tz)::date;
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = uid;
  v_goal := coalesce(v_goal, 128);

  with d as (
    select public.tally_day_in(created_at, v_tz) as day, sum(amount_oz) as oz, count(*) as n
    from water_entries where user_id = uid group by 1
  ),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments where user_id = uid group by 1),
  dg as (select d.day, d.oz, d.n, v_goal + coalesce(adj.oz, 0) as goal from d left join adj on adj.day = d.day),
  g as (select day from dg where oz >= goal),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp),
  series as (
    select s::date as day, coalesce(d.oz, 0) as oz, coalesce(d.n, 0) as n, v_goal + coalesce(adj.oz, 0) as goal
    from generate_series(v_today - (v_days - 1), v_today, interval '1 day') s
    left join d on d.day = s::date left join adj on adj.day = s::date
  )
  select jsonb_build_object(
    'today', v_today,
    'timezone', v_tz,
    'goal_oz', v_goal,
    'today_goal_oz', v_goal + coalesce((select oz from adj where day = v_today), 0),
    'today_adjustments', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'oz', oz, 'detail', detail) order by created_at)
                                   from daily_adjustments where user_id = uid and local_day = v_today), '[]'::jsonb),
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
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date', day, 'oz', round(oz, 1), 'logs', n, 'goal', goal) order by day) from series), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.get_hydration_overview_for(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text := public.user_tz(p_uid);
  v_today date := (now() at time zone public.user_tz(p_uid))::date;
  v_goal numeric; res jsonb;
begin
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  with d as (select public.tally_day_in(created_at, v_tz) as day, sum(amount_oz) as oz from water_entries where user_id = p_uid group by 1),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments where user_id = p_uid group by 1),
  g as (select d.day from d left join adj on adj.day = d.day where d.oz >= v_goal + coalesce(adj.oz, 0)),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp)
  select jsonb_build_object('current_streak', coalesce((select len from runs where e >= v_today - 1 order by e desc limit 1), 0),
                            'today_goal_oz', v_goal + coalesce((select oz from adj where day = v_today), 0)) into res;
  return res;
end;
$$;
revoke all on function public.get_hydration_overview_for(uuid) from public, anon, authenticated;
grant execute on function public.get_hydration_overview_for(uuid) to service_role;

-- ---------------------------------------------------------------- habit profile + coach use each user's zone
create or replace function public.compute_habit_profile(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tz text := public.user_tz(p_uid);
  win constant int := 28;
  v_today date := (now() at time zone public.user_tz(p_uid))::date;
  v_start date := (now() at time zone public.user_tz(p_uid))::date - 28;
  v_goal numeric;
  v_wake time;
  v_sleep time;
  result jsonb;
begin
  select coalesce(daily_goal_oz, 128), coalesce(wake_time, '07:00'), coalesce(sleep_time, '23:00')
    into v_goal, v_wake, v_sleep from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128); v_wake := coalesce(v_wake, '07:00'); v_sleep := coalesce(v_sleep, '23:00');

  with e as (
    select (created_at at time zone tz)::date as d,
           extract(hour from created_at at time zone tz)::int as h,
           (extract(hour from created_at at time zone tz) * 60 + extract(minute from created_at at time zone tz))::int as m,
           amount_oz as oz, source
    from water_entries
    where user_id = p_uid
      and created_at >= (v_start::timestamp at time zone tz)
      and created_at <  (v_today::timestamp at time zone tz)
  ),
  days as (select d, sum(oz) as oz, min(m) as first_m, max(m) as last_m, count(*) as n from e group by d),
  cal as (
    select s::date as d, coalesce(days.oz, 0) as oz
    from generate_series(v_start, v_today - 1, interval '1 day') s left join days on days.d = s::date
  ),
  hourly as (
    select g.h, coalesce(sum(e.oz), 0) / win as avg_oz
    from generate_series(0, 23) g(h) left join e on e.h = g.h group by g.h
  ),
  slump as (  -- 3-hour daytime window with the least drinking
    select a.h as start_h, a.avg_oz + b.avg_oz + c.avg_oz as oz
    from hourly a join hourly b on b.h = a.h + 1 join hourly c on c.h = a.h + 2
    where a.h between greatest(extract(hour from v_wake)::int + 1, 8) and 18
    order by oz asc, a.h asc limit 1
  ),
  weekday as (
    select extract(dow from d)::int as dow, avg(oz) as avg_oz from cal group by 1
  ),
  gaps as (
    select m - lag(m) over (partition by d order by m) as gap from e
  )
  select jsonb_build_object(
    'window_days', win,
    'active_days', (select count(*) from days),
    'status', case when (select count(*) from days) < 3 then 'learning' else 'ready' end,
    'goal_oz', v_goal,
    'wake_time', to_char(v_wake, 'HH24:MI'),
    'sleep_time', to_char(v_sleep, 'HH24:MI'),
    'avg_daily_oz', round((select avg(oz) from cal), 1),
    'avg_active_day_oz', round(coalesce((select avg(oz) from days), 0), 1),
    'goal_hit_rate', round((select count(*) filter (where oz >= v_goal)::numeric / win from cal), 3),
    'logged_day_rate', round((select count(*)::numeric / win from days), 3),
    'consistency', round(coalesce((select 1 - least(1, stddev_pop(oz) / nullif(avg(oz), 0)) from cal), 0), 3),
    'first_sip_minute', (select round(percentile_cont(0.5) within group (order by first_m))::int from days),
    'last_sip_minute', (select round(percentile_cont(0.5) within group (order by last_m))::int from days),
    'median_gap_minutes', (select round(percentile_cont(0.5) within group (order by gap))::int from gaps where gap is not null),
    'avg_drink_oz', round(coalesce((select avg(oz) from e), 0), 1),
    'drinks_per_active_day', round(coalesce((select avg(n) from days), 0), 1),
    'morning_share', round(coalesce((select sum(oz) filter (where h < 12) / nullif(sum(oz), 0) from e), 0), 3),
    'evening_share', round(coalesce((select sum(oz) filter (where h >= 19) / nullif(sum(oz), 0) from e), 0), 3),
    'nfc_share', round(coalesce((select count(*) filter (where source = 'nfc')::numeric / nullif(count(*), 0) from e), 0), 3),
    'peak_hour', (select h from hourly order by avg_oz desc, h limit 1),
    'slump_start_hour', (select start_h from slump),
    'hourly_avg_oz', (select jsonb_agg(round(avg_oz, 1) order by h) from hourly),
    'weekday_avg_oz', (select jsonb_agg(round(avg_oz, 1) order by dow) from weekday),
    'best_weekday', (select dow from weekday order by avg_oz desc limit 1),
    'worst_weekday', (select dow from weekday order by avg_oz asc limit 1),
    'last7_avg_oz', round((select avg(oz) from cal where d >= v_today - 7), 1),
    'prior21_avg_oz', round((select avg(oz) from cal where d < v_today - 7), 1)
  ) into result;
  return result;
end;
$$;

create or replace function public.coach_claim_notifications(p_force_user uuid default null)
returns table (user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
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
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind <> 'test') as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind <> 'test') as last_sent,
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

      declare
        expected numeric := r.goal * coach_expected_fraction(now_min, r.wake, r.sleep);
        deficit numeric := expected - r.today_oz;
        since_drink interval := now() - coalesce(r.last_drink, now() - interval '1 day');
        streak int := coalesce((public.get_hydration_overview_for(r.uid)->>'current_streak')::int, 0);
        slump int := (r.hp->>'slump_start_hour')::int;
        kinds text[] := coalesce(r.kinds, '{}');
        wake_min int := extract(hour from r.wake) * 60 + extract(minute from r.wake);
        sleep_min int := extract(hour from r.sleep) * 60 + extract(minute from r.sleep);
      begin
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
        elsif streak >= 2 and now_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          k := 'streak'; ti := format('Keep your %s-day streak', streak);
          bo := format('%s oz to go before bed. %s', round(r.goal - r.today_oz),
                case when r.goal - r.today_oz <= r.bottle then 'One more bottle gets you there.'
                     else format('That''s about %s bottles.', ceil((r.goal - r.today_oz) / r.bottle)) end); u := '/';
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
$$;

-- Re-grant (create or replace keeps grants, but be explicit).
revoke all on function public.coach_claim_notifications(uuid) from public, anon, authenticated;
grant execute on function public.coach_claim_notifications(uuid) to service_role;
revoke all on function public.compute_habit_profile(uuid) from public, anon, authenticated;
