-- Coach memory: a per-user habit profile learned from the last 28 complete days.
-- Recomputed nightly by pg_cron and on demand when stale (> 12h).

create extension if not exists pg_cron;

create table if not exists public.habit_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  profile jsonb not null,
  computed_at timestamptz not null default now()
);
alter table public.habit_profiles enable row level security;
drop policy if exists habit_profiles_select_own on public.habit_profiles;
create policy habit_profiles_select_own on public.habit_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert/update/delete policies: only the functions below write here.

create or replace function public.compute_habit_profile(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'America/New_York';
  win constant int := 28;
  v_today date := public.tally_today();
  v_start date := public.tally_today() - 28;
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

create or replace function public.refresh_habit_profile(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p jsonb := public.compute_habit_profile(p_uid);
begin
  insert into habit_profiles (user_id, profile, computed_at) values (p_uid, p, now())
  on conflict (user_id) do update set profile = excluded.profile, computed_at = excluded.computed_at;
  return p;
end;
$$;

-- Called by the app: returns the caller's profile, recomputing if older than 12 hours.
create or replace function public.get_habit_profile()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  rec habit_profiles%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into rec from habit_profiles where user_id = uid;
  if not found or rec.computed_at < now() - interval '12 hours' then
    return public.refresh_habit_profile(uid) || jsonb_build_object('computed_at', now());
  end if;
  return rec.profile || jsonb_build_object('computed_at', rec.computed_at);
end;
$$;

-- Nightly: everyone who logged in the last 28 days.
create or replace function public.refresh_all_habit_profiles()
returns int language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  for u in select distinct user_id from water_entries where created_at > now() - interval '29 days' loop
    perform public.refresh_habit_profile(u);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.compute_habit_profile(uuid) from public, anon, authenticated;
revoke all on function public.refresh_habit_profile(uuid) from public, anon, authenticated;
revoke all on function public.refresh_all_habit_profiles() from public, anon, authenticated;
revoke all on function public.get_habit_profile() from public, anon;
grant execute on function public.get_habit_profile() to authenticated;

-- 3:15 AM Eastern (08:15 UTC; 07:15 UTC during daylight time is also off-peak).
select cron.unschedule(jobid) from cron.job where jobname = 'refresh-habit-profiles';
select cron.schedule('refresh-habit-profiles', '15 8 * * *', $$select public.refresh_all_habit_profiles()$$);
