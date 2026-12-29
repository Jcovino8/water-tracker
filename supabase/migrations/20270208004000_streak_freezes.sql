-- 0031 Streak freezes (additive only).
-- Earn 1 freeze per 7 goal days in the current run, bank at most 2 (excess is lost while full).
-- Applied automatically: if yesterday's goal was missed, the run before it is >= 3 goal days and a
-- freeze is banked, yesterday is stored as frozen. A frozen day bridges the run (continuity) but is
-- not a goal day and does not add to streak length.
-- Overview gains new keys only: freezes_banked, frozen_days. Existing keys keep their meaning.

create table if not exists public.streak_freezes (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.streak_freezes enable row level security;
drop policy if exists "streak_freezes select own" on public.streak_freezes;
create policy "streak_freezes select own" on public.streak_freezes for select to authenticated using (user_id = auth.uid());
-- Inserts only through apply_streak_freeze (security definer).
revoke insert, update, delete, truncate on public.streak_freezes from anon, authenticated;

-- Goal days in the run that ends at p_through (goal days + frozen days, no gaps), and freezes banked at its end.
create or replace function public.streak_freeze_state(p_uid uuid, p_through date)
returns table (run_goal_days int, banked int)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_goal numeric;
  d date := p_through;
  kinds text[] := '{}';   -- walked backwards: 'g' goal day, 'f' frozen day
  k text;
  cnt int := 0;
  bank int := 0;
  oz numeric;
begin
  -- Callable by the signed-in user for themselves only (the overview runs as the caller).
  if auth.uid() is not null and p_uid <> auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  loop
    exit when d < p_through - 730;
    if exists (select 1 from streak_freezes where user_id = p_uid and day = d) then
      kinds := kinds || 'f'::text;
    else
      select coalesce(sum(amount_oz), 0) into oz from water_entries where user_id = p_uid and local_day = d;
      exit when oz <= 0 or oz < public.goal_on(p_uid, d, v_goal)
        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = p_uid and a.local_day = d), 0);
      kinds := kinds || 'g'::text;
    end if;
    d := d - 1;
  end loop;
  -- Replay forwards so freezes are earned and spent in order.
  for i in reverse coalesce(array_length(kinds, 1), 0) .. 1 loop
    k := kinds[i];
    if k = 'g' then
      cnt := cnt + 1;
      if cnt % 7 = 0 then bank := least(2, bank + 1); end if;
    else
      bank := greatest(0, bank - 1);
    end if;
  end loop;
  return query select cnt, bank;
end;
$$;
revoke all on function public.streak_freeze_state(uuid, date) from public, anon;
grant execute on function public.streak_freeze_state(uuid, date) to authenticated;

-- Called by the client on Home load. Idempotent; returns applied=true only on the call that froze yesterday.
create or replace function public.apply_streak_freeze()
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_today date;
  y date;
  v_goal numeric;
  oz numeric;
  st record;
  n int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v_today := (now() at time zone public.user_tz(uid))::date;
  y := v_today - 1;
  if exists (select 1 from streak_freezes where user_id = uid and day = y) then
    return jsonb_build_object('applied', false, 'day', y, 'reason', 'already');
  end if;
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = uid;
  v_goal := coalesce(v_goal, 128);
  select coalesce(sum(amount_oz), 0) into oz from water_entries where user_id = uid and local_day = y;
  if oz > 0 and oz >= public.goal_on(uid, y, v_goal)
      + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = uid and a.local_day = y), 0) then
    return jsonb_build_object('applied', false, 'reason', 'met');
  end if;
  select * into st from public.streak_freeze_state(uid, y - 1);
  if st.run_goal_days < 3 or st.banked < 1 then
    return jsonb_build_object('applied', false, 'reason', 'not_eligible');
  end if;
  insert into streak_freezes (user_id, day) values (uid, y) on conflict do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('applied', n > 0, 'day', y, 'banked', st.banked - 1);
end;
$$;
revoke all on function public.apply_streak_freeze() from public, anon;
grant execute on function public.apply_streak_freeze() to authenticated;

-- Overview: frozen days bridge runs; goal_days and best_day unchanged; two new keys.
create or replace function public.get_hydration_overview(p_days integer default 30)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public'
as $function$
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
    select local_day as day, sum(amount_oz) as oz, count(*) as n
    from water_entries where user_id = uid group by 1
  ),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments where user_id = uid group by 1),
  dg as (select d.day, d.oz, d.n, public.goal_on(uid, d.day, v_goal) + coalesce(adj.oz, 0) as goal from d left join adj on adj.day = d.day),
  g as (select day from dg where oz >= goal),
  fz as (select day from streak_freezes where user_id = uid),
  cont as (select day, true as goal from g union all select day, false from fz where day not in (select day from g)),
  isl as (select day, goal, day - (row_number() over (order by day))::int as grp from cont),
  runs as (select max(day) as e, (count(*) filter (where goal))::int as len from isl group by grp),
  series as (
    select s::date as day, coalesce(d.oz, 0) as oz, coalesce(d.n, 0) as n, public.goal_on(uid, s::date, v_goal) + coalesce(adj.oz, 0) as goal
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
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date', day, 'oz', round(oz, 1), 'logs', n, 'goal', goal) order by day) from series), '[]'::jsonb),
    'freezes_banked', (select banked from public.streak_freeze_state(uid,
        case when exists (select 1 from g where day = v_today) then v_today else v_today - 1 end)),
    'frozen_days', coalesce((select jsonb_agg(day order by day) from fz where day > v_today - 31), '[]'::jsonb)
  ) into result;
  return result;
end;
$function$;

create or replace function public.get_hydration_overview_for(p_uid uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_tz text := public.user_tz(p_uid);
  v_today date := (now() at time zone public.user_tz(p_uid))::date;
  v_goal numeric; res jsonb;
begin
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  with d as (select local_day as day, sum(amount_oz) as oz from water_entries where user_id = p_uid group by 1),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments where user_id = p_uid group by 1),
  g as (select d.day from d left join adj on adj.day = d.day where d.oz >= public.goal_on(p_uid, d.day, v_goal) + coalesce(adj.oz, 0)),
  fz as (select day from streak_freezes where user_id = p_uid),
  cont as (select day, true as goal from g union all select day, false from fz where day not in (select day from g)),
  isl as (select day, goal, day - (row_number() over (order by day))::int as grp from cont),
  runs as (select max(day) as e, (count(*) filter (where goal))::int as len from isl group by grp)
  select jsonb_build_object('current_streak', coalesce((select len from runs where e >= v_today - 1 order by e desc limit 1), 0),
                            'today_goal_oz', v_goal + coalesce((select oz from adj where day = v_today), 0)) into res;
  return res;
end;
$function$;
