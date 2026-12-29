-- 0042: goal history. Changing the daily goal now changes today and later days only, so past goal days,
-- streaks, Trends bars, and goal_days challenges can't be rewritten by raising or lowering the goal after the fact.
-- Additive: a new table, a helper, and a trigger. Functions are copied from live (pg_get_functiondef) and changed only where they read the base goal.

create table if not exists public.goal_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  effective_day date not null,
  goal_oz numeric not null,
  created_at timestamptz not null default now(),
  primary key (user_id, effective_day)
);
alter table public.goal_history enable row level security;
drop policy if exists goal_history_select_own on public.goal_history;
create policy goal_history_select_own on public.goal_history for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.goal_history from anon, authenticated;
grant select on public.goal_history to authenticated;

-- Everyone's current goal applies to all of their existing history (same as before this change).
insert into public.goal_history (user_id, effective_day, goal_oz)
select id, date '2000-01-01', daily_goal_oz from public.tracker_settings where daily_goal_oz is not null
on conflict do nothing;

-- Base goal in effect on a day: the latest change on or before that day, else the fallback (the current goal).
create or replace function public.goal_on(p_uid uuid, p_day date, p_fallback numeric)
returns numeric language sql stable set search_path = public as $$
  select coalesce((select goal_oz from goal_history where user_id = p_uid and effective_day <= p_day
                    order by effective_day desc limit 1), p_fallback)
$$;

create or replace function public.record_goal_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.daily_goal_oz is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.daily_goal_oz is not distinct from old.daily_goal_oz then return new; end if;
  end if;
  -- A re-created settings row (delete + insert) must not rewrite the past, so only seed when there is no history yet.
  if tg_op = 'INSERT' and not exists (select 1 from goal_history where user_id = new.id) then
    insert into goal_history (user_id, effective_day, goal_oz) values (new.id, date '2000-01-01', new.daily_goal_oz)
    on conflict do nothing;
  else
    insert into goal_history (user_id, effective_day, goal_oz)
    values (new.id, (now() at time zone public.user_tz(new.id))::date, new.daily_goal_oz)
    on conflict (user_id, effective_day) do update set goal_oz = excluded.goal_oz, created_at = now();
  end if;
  return new;
end $$;
drop trigger if exists tracker_settings_goal_history on public.tracker_settings;
create trigger tracker_settings_goal_history after insert or update of daily_goal_oz on public.tracker_settings
  for each row execute function public.record_goal_history();

-- Direct REST writes may only touch today and later. RPCs (security definer) and the service role are unaffected.
create or replace function public.guard_past_adjustments()
returns trigger language plpgsql set search_path = public as $$
declare v_today date;
begin
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;
  v_today := (now() at time zone public.user_tz(auth.uid()))::date;
  if (tg_op in ('UPDATE', 'DELETE') and old.local_day < v_today) or (tg_op in ('INSERT', 'UPDATE') and new.local_day < v_today) then
    raise exception 'Past days can''t be changed.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists daily_adjustments_guard_past on public.daily_adjustments;
create trigger daily_adjustments_guard_past before insert or update or delete on public.daily_adjustments
  for each row execute function public.guard_past_adjustments();

CREATE OR REPLACE FUNCTION public.dismiss_adjustment(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date and kind in ('recovery','catchup','caffeine');
  if found then return true; end if;
  -- Synced workouts: dismiss the same way so the next sync doesn't bring them back.
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date and external_id is not null;
  if found then return true; end if;
  delete from daily_adjustments where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date;
  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_hydration_overview(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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
  dg as (select d.day, d.oz, d.n, public.goal_on(uid, d.day, v_goal) + coalesce(adj.oz, 0) as goal from d left join adj on adj.day = d.day),
  g as (select day from dg where oz >= goal),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp),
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
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date', day, 'oz', round(oz, 1), 'logs', n, 'goal', goal) order by day) from series), '[]'::jsonb)
  ) into result;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_hydration_overview_for(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tz text := public.user_tz(p_uid);
  v_today date := (now() at time zone public.user_tz(p_uid))::date;
  v_goal numeric; res jsonb;
begin
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  with d as (select public.tally_day_in(created_at, v_tz) as day, sum(amount_oz) as oz from water_entries where user_id = p_uid group by 1),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments where user_id = p_uid group by 1),
  g as (select d.day from d left join adj on adj.day = d.day where d.oz >= public.goal_on(p_uid, d.day, v_goal) + coalesce(adj.oz, 0)),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp)
  select jsonb_build_object('current_streak', coalesce((select len from runs where e >= v_today - 1 order by e desc limit 1), 0),
                            'today_goal_oz', v_goal + coalesce((select oz from adj where day = v_today), 0)) into res;
  return res;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_dynamic_goal(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz text := public.user_tz(p_uid);
  d date := (now() at time zone tz)::date;
  base numeric;
  y_oz numeric; y_goal numeric; y_logs int;
  v_oz numeric; v_detail jsonb;
  rec record;
  caf int;
begin
  select coalesce(daily_goal_oz, 128) into base from tracker_settings where id = p_uid;
  base := coalesce(base, 128);

  -- 1) Synced workouts -> one workout adjustment each (same rates as manual: 8/12/16 oz per 30 min).
  for rec in
    select w.* from health_workouts w
    where w.user_id = p_uid and public.tally_day_in(w.started_at, tz) = d and w.minutes >= 5
  loop
    v_oz := public.activity_oz(rec.sport, rec.minutes, rec.intensity);
    insert into daily_adjustments (user_id, local_day, kind, oz, detail, source, external_id)
    values (p_uid, d, 'workout', v_oz,
      jsonb_build_object('minutes', round(rec.minutes), 'intensity', coalesce(rec.intensity, 'moderate'),
                         'activity', coalesce(rec.sport, 'Workout'), 'source', rec.provider),
      rec.provider, rec.provider || ':' || rec.external_id)
    on conflict (user_id, source, external_id) where external_id is not null
    do update set oz = excluded.oz, detail = excluded.detail;
  end loop;

  -- 2) Recovery / sleep: low recovery (<34%) or short sleep (<6h) -> +8 oz.
  select max(recovery_score) filter (where recovery_score is not null) as rs, max(sleep_hours) as sh
    into rec from health_daily where user_id = p_uid and local_day = d;
  v_oz := case when rec.rs < 34 or rec.sh < 6 then 8 else 0 end;
  v_detail := jsonb_strip_nulls(jsonb_build_object('recovery', round(rec.rs), 'sleep_hours', round(rec.sh, 1)));
  perform public._upsert_auto_adjustment(p_uid, d, 'recovery', v_oz, v_detail);

  -- 3) Catch-up: if yesterday you logged but fell >20% short, add a quarter of the gap (max 16 oz).
  select coalesce(sum(amount_oz), 0), count(*) into y_oz, y_logs from water_entries
    where user_id = p_uid and public.tally_day_in(created_at, tz) = d - 1;
  select public.goal_on(p_uid, d - 1, base) + coalesce(sum(oz), 0) into y_goal from daily_adjustments
    where user_id = p_uid and local_day = d - 1 and not coalesce((detail->>'dismissed')::boolean, false);
  v_oz := case when y_logs > 0 and y_oz < y_goal * 0.8 then least(16, greatest(4, round((y_goal - y_oz) * 0.25 / 4) * 4)) else 0 end;
  perform public._upsert_auto_adjustment(p_uid, d, 'catchup', v_oz, jsonb_build_object('yesterday_oz', round(y_oz), 'yesterday_goal', round(y_goal)));

  return jsonb_build_object('ok', true, 'day', d);
end;
$function$;

CREATE OR REPLACE FUNCTION public.cap_goal_adjustment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  base numeric; others numeric; alc numeric; room numeric; asked numeric := new.oz;
begin
  if coalesce((new.detail->>'dismissed')::boolean, false) or new.oz <= 0 then return new; end if;
  -- Serialise per user/day so concurrent inserts can't both squeeze under the cap.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text || new.local_day::text));
  select coalesce(daily_goal_oz, 64) into base from tracker_settings where id = new.user_id;
  base := public.goal_on(new.user_id, new.local_day, coalesce(base, 64));
  select coalesce(sum(oz), 0),
         coalesce(sum(oz) filter (where kind = 'alcohol'), 0)
    into others, alc
    from daily_adjustments
   where user_id = new.user_id and local_day = new.local_day and id is distinct from new.id
     and not coalesce((detail->>'dismissed')::boolean, false);
  if new.kind = 'alcohol' then
    new.oz := least(new.oz, greatest(0, 32 - alc));
    if new.oz <= 0 then
      raise exception 'Fathom offsets up to 4 drinks a day. More water won''t cancel out more alcohol, so pace yourself and add electrolytes.' using errcode = 'P0001';
    end if;
  end if;
  room := greatest(0, least(48, 192 - base) - others);
  new.oz := least(new.oz, room);
  if new.oz <= 0 and new.kind = 'alcohol' then
    raise exception 'Today''s goal is already at the safe maximum. Drinking far more than that isn''t healthy.' using errcode = 'P0001';
  end if;
  if new.oz < asked then new.detail := coalesce(new.detail, '{}'::jsonb) || jsonb_build_object('capped', true); end if;
  return new;
end;
$function$;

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
        coalesce((select sum(least(x.oz, public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0)))
                  from (select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      else
        (select count(*) from (
           select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
           from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
           group by 1) x
         where x.oz >= public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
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
$function$;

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
    select mem.user_id, public.tally_day_in(e.created_at, mem.tz) as day, sum(e.amount_oz) as oz
    from mem join water_entries e on e.user_id = mem.user_id
     and e.created_at >= (mem.m_start::timestamp at time zone mem.tz)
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
        'pct', case when visible then round(least(coalesce(oz_c, 0) / nullif(goal, 0), 1) * 100) end,
        'goal_days', case when visible then goal_days end,
        'today_pct', case when visible then round(least(coalesce(today_oz, 0) / nullif(today_goal, 0), 1) * 100) end)
        order by visible desc, case when visible then coalesce(oz_c, 0) / nullif(goal, 0) end desc nulls last, case when visible then oz_c end desc nulls last, display_name) from board), '[]'::jsonb)
  ) into res;
  return res;
end;
$function$;
