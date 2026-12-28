-- Coach reminders: push subscriptions, per-user settings, a send log, and the
-- rules engine that decides who gets nudged. Sending happens in the
-- `coach-push` edge function, triggered every 15 minutes by pg_cron.

create extension if not exists pg_net;

-- ---------------------------------------------------------------- secrets
-- Server-only key/value store. RLS on with no policies + revoked grants, so only
-- security-definer functions and the service role can read it.
create table if not exists public.app_secrets (key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
-- Values (VAPID keys, cron secret) are inserted out-of-band, never committed.

create or replace function public.get_vapid_public_key()
returns text language sql stable security definer set search_path = public as $$
  select value from app_secrets where key = 'vapid_public_key'
$$;
revoke all on function public.get_vapid_public_key() from public;
grant execute on function public.get_vapid_public_key() to anon, authenticated;

-- ---------------------------------------------------------------- tables
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth text not null check (length(auth) between 10 and 100),
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count int not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.coach_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  quiet_start time not null default '21:30',
  quiet_end time not null default '08:00',
  max_per_day int not null default 4 check (max_per_day between 1 and 8),
  updated_at timestamptz not null default now()
);
alter table public.coach_settings enable row level security;
drop policy if exists coach_settings_own on public.coach_settings;
create policy coach_settings_own on public.coach_settings
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.coach_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  url text not null default '/',
  local_day date not null,
  sent_at timestamptz not null default now(),
  delivered int not null default 0
);
create index if not exists coach_notifications_user_day_idx on public.coach_notifications (user_id, local_day);
alter table public.coach_notifications enable row level security;
drop policy if exists coach_notifications_select_own on public.coach_notifications;
create policy coach_notifications_select_own on public.coach_notifications
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- client RPCs
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select count(*) from push_subscriptions where user_id = uid) >= 10 then
    delete from push_subscriptions where id = (select id from push_subscriptions where user_id = uid order by created_at limit 1);
  end if;
  -- Re-subscribing the same device moves it to the current user (shared phones).
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update set user_id = uid, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, failure_count = 0, created_at = now();
  insert into coach_settings (user_id, enabled) values (uid, true)
  on conflict (user_id) do update set enabled = true, updated_at = now();
  return true;
end;
$$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- rules engine
-- Front-loaded expected-intake curve (matches lib/hydrationPlan.ts): window runs
-- wake -> sleep - 60 min; control points (0,0) (.25,.35) (.5,.65) (.75,.85) (1,1).
create or replace function public.coach_expected_fraction(p_now_min int, p_wake time, p_sleep time)
returns numeric language plpgsql immutable as $$
declare
  w int := extract(hour from p_wake) * 60 + extract(minute from p_wake);
  s int := extract(hour from p_sleep) * 60 + extract(minute from p_sleep);
  n int := p_now_min;
  f numeric;
begin
  if s <= w then s := s + 1440; end if;
  s := s - 60;
  if n < w then n := n + 1440; end if;
  f := greatest(0, least(1, (n - w)::numeric / nullif(s - w, 0)));
  return case
    when f <= .25 then f / .25 * .35
    when f <= .5 then .35 + (f - .25) / .25 * .30
    when f <= .75 then .65 + (f - .5) / .25 * .20
    else .85 + (f - .75) / .25 * .15 end;
end;
$$;

create or replace function public.coach_in_window(p_now time, p_start time, p_end time)
returns boolean language sql immutable as $$
  select case when p_start <= p_end then p_now >= p_start and p_now < p_end
              else p_now >= p_start or p_now < p_end end
$$;

-- Picks at most one reminder per eligible user, logs it, and returns it for delivery.
-- Service role only. p_force_user sends a test to one user regardless of rules.
create or replace function public.coach_claim_notifications(p_force_user uuid default null)
returns table (user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  tz constant text := 'America/New_York';
  now_local timestamp := now() at time zone tz;
  t time := now_local::time;
  now_min int := extract(hour from now_local) * 60 + extract(minute from now_local);
  today date := now_local::date;
  r record;
  k text; ti text; bo text; u text;
begin
  for r in
    select cs.user_id as uid, cs.max_per_day, cs.quiet_start, cs.quiet_end,
           coalesce(ts.daily_goal_oz, 128) as goal, coalesce(ts.bottle_size_oz, 25) as bottle,
           coalesce(ts.wake_time, '07:00') as wake, coalesce(ts.sleep_time, '23:00') as sleep,
           coalesce(pr.display_name, 'there') as name,
           hp.profile as hp,
           coalesce((select sum(amount_oz) from water_entries we where we.user_id = cs.user_id
                     and we.created_at >= (today::timestamp at time zone tz)), 0) as today_oz,
           (select max(created_at) from water_entries we where we.user_id = cs.user_id) as last_drink,
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = today and cn.kind <> 'test') as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind <> 'test') as last_sent,
           (select array_agg(kind) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = today) as kinds
    from coach_settings cs
    left join tracker_settings ts on ts.id = cs.user_id
    left join profiles pr on pr.id = cs.user_id
    left join habit_profiles hp on hp.user_id = cs.user_id
    where (p_force_user is null and cs.enabled or cs.user_id = p_force_user)
      and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
  loop
    k := null;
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

-- Streak helper usable without a user session (service role).
create or replace function public.get_hydration_overview_for(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_goal numeric; v_today date := public.tally_today(); res jsonb;
begin
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  with d as (select public.tally_day(created_at) as day, sum(amount_oz) as oz from water_entries where user_id = p_uid group by 1),
  g as (select day from d where oz >= v_goal),
  isl as (select day, day - (row_number() over (order by day))::int as grp from g),
  runs as (select max(day) as e, count(*)::int as len from isl group by grp)
  select jsonb_build_object('current_streak', coalesce((select len from runs where e >= v_today - 1 order by e desc limit 1), 0)) into res;
  return res;
end;
$$;

revoke all on function public.coach_claim_notifications(uuid) from public, anon, authenticated;
revoke all on function public.get_hydration_overview_for(uuid) from public, anon, authenticated;
grant execute on function public.coach_claim_notifications(uuid) to service_role;
grant execute on function public.get_hydration_overview_for(uuid) to service_role;

-- Delivery bookkeeping from the edge function.
create or replace function public.coach_mark_delivery(p_endpoint text, p_ok boolean, p_gone boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_gone then delete from push_subscriptions where endpoint = p_endpoint; return; end if;
  update push_subscriptions set
    last_success_at = case when p_ok then now() else last_success_at end,
    failure_count = case when p_ok then 0 else failure_count + 1 end
  where endpoint = p_endpoint;
  delete from push_subscriptions where endpoint = p_endpoint and failure_count >= 5;
end;
$$;
revoke all on function public.coach_mark_delivery(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.coach_mark_delivery(text, boolean, boolean) to service_role;
