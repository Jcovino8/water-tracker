-- Health sync (WHOOP, Apple Health via Shortcuts; Fitbit/Garmin later) + a dynamic daily goal
-- that reacts to synced activity, recovery, yesterday's intake and what else you drank.

-- ---------------------------------------------------------------- drink types
-- amount_oz stays the *hydration* value so every total/streak keeps working;
-- volume_oz is what was actually poured.
alter table public.water_entries
  add column if not exists drink_type text not null default 'water',
  add column if not exists volume_oz numeric;
alter table public.water_entries drop constraint if exists water_entries_drink_type_check;
alter table public.water_entries add constraint water_entries_drink_type_check
  check (drink_type in ('water','sparkling','electrolyte','tea','coffee','juice','milk','soda','sports','energy'));

create or replace function public.drink_factor(p_type text)
returns numeric language sql immutable as $$
  select case p_type
    when 'water' then 1.0 when 'sparkling' then 1.0 when 'electrolyte' then 1.0 when 'sports' then 1.0
    when 'milk' then 1.0 when 'tea' then 0.9 when 'juice' then 0.9 when 'soda' then 0.85
    when 'coffee' then 0.8 when 'energy' then 0.7 else 1.0 end
$$;

-- Server computes the hydration value for non-water drinks.
create or replace function public.apply_drink_factor()
returns trigger language plpgsql as $$
begin
  if new.drink_type is distinct from 'water' then
    new.volume_oz := coalesce(new.volume_oz, new.amount_oz);
    new.amount_oz := round(new.volume_oz * public.drink_factor(new.drink_type), 1);
  end if;
  return new;
end;
$$;
drop trigger if exists water_entries_drink_factor on public.water_entries;
create trigger water_entries_drink_factor before insert on public.water_entries
  for each row execute function public.apply_drink_factor();

-- ---------------------------------------------------------------- adjustments: new kinds + sources
alter table public.daily_adjustments drop constraint if exists daily_adjustments_kind_check;
alter table public.daily_adjustments add constraint daily_adjustments_kind_check
  check (kind in ('heat','workout','alcohol','recovery','catchup','caffeine'));
alter table public.daily_adjustments
  add column if not exists source text not null default 'manual',
  add column if not exists external_id text;
create unique index if not exists daily_adjustments_external on public.daily_adjustments (user_id, source, external_id) where external_id is not null;
create unique index if not exists daily_adjustments_auto_once on public.daily_adjustments (user_id, local_day, kind) where kind in ('recovery','catchup','caffeine');

-- ---------------------------------------------------------------- health connections (server-only)
create table if not exists public.health_connections (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('whoop','apple','fitbit','garmin')),
  external_user_id text,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  ingest_token_hash text,           -- apple: sha256 of the Shortcut token
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);
create unique index if not exists health_connections_ingest on public.health_connections (ingest_token_hash) where ingest_token_hash is not null;
alter table public.health_connections enable row level security;
revoke all on public.health_connections from anon, authenticated;

create table if not exists public.health_oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  verifier text,
  created_at timestamptz not null default now()
);
alter table public.health_oauth_states enable row level security;
revoke all on public.health_oauth_states from anon, authenticated;

create table if not exists public.health_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  external_id text not null,
  started_at timestamptz not null,
  minutes numeric not null check (minutes between 0 and 1440),
  sport text,
  intensity text check (intensity in ('light','moderate','hard')),
  avg_hr int, strain numeric, kilojoules numeric,
  unique (user_id, provider, external_id)
);
alter table public.health_workouts enable row level security;
drop policy if exists health_workouts_read on public.health_workouts;
create policy health_workouts_read on public.health_workouts for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.health_workouts from anon, authenticated;

create table if not exists public.health_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  local_day date not null,
  recovery_score numeric, sleep_hours numeric, resting_hr numeric,
  primary key (user_id, provider, local_day)
);
alter table public.health_daily enable row level security;
drop policy if exists health_daily_read on public.health_daily;
create policy health_daily_read on public.health_daily for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.health_daily from anon, authenticated;

-- Client-safe view of connections (no tokens).
create or replace function public.get_health_connections()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('provider', provider, 'last_sync_at', last_sync_at, 'last_error', last_error,
    'connected_at', created_at, 'has_token', access_token is not null or ingest_token_hash is not null)), '[]'::jsonb)
  from health_connections where user_id = auth.uid()
$$;

-- Apple Health via iOS Shortcuts: issue a personal token (shown once).
create or replace function public.create_apple_ingest_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare tok text := 'tly_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into health_connections (user_id, provider, ingest_token_hash)
  values (auth.uid(), 'apple', encode(extensions.digest(tok, 'sha256'), 'hex'))
  on conflict (user_id, provider) do update set ingest_token_hash = excluded.ingest_token_hash, last_error = null;
  return tok;
end;
$$;

create or replace function public.disconnect_health(p_provider text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from health_connections where user_id = auth.uid() and provider = p_provider;
  delete from health_workouts where user_id = auth.uid() and provider = p_provider;
  delete from health_daily where user_id = auth.uid() and provider = p_provider;
  delete from daily_adjustments where user_id = auth.uid() and source = p_provider and local_day >= public.tally_today();
  return true;
end;
$$;

-- ---------------------------------------------------------------- dynamic goal engine
-- Recomputes today's automatic adjustments for one user. Idempotent; safe to call often.
create or replace function public.refresh_dynamic_goal(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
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
    v_oz := least(64, round(rec.minutes / 30.0 * case rec.intensity when 'light' then 8 when 'hard' then 16 else 12 end));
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
  select base + coalesce(sum(oz), 0) into y_goal from daily_adjustments
    where user_id = p_uid and local_day = d - 1 and not coalesce((detail->>'dismissed')::boolean, false);
  v_oz := case when y_logs > 0 and y_oz < y_goal * 0.8 then least(16, greatest(4, round((y_goal - y_oz) * 0.25 / 4) * 4)) else 0 end;
  perform public._upsert_auto_adjustment(p_uid, d, 'catchup', v_oz, jsonb_build_object('yesterday_oz', round(y_oz), 'yesterday_goal', round(y_goal)));

  -- 4) Caffeine: beyond 2 coffees/energy drinks today, +8 oz each (max 24).
  select count(*) into caf from water_entries
    where user_id = p_uid and drink_type in ('coffee','energy') and public.tally_day_in(created_at, tz) = d;
  v_oz := least(24, greatest(0, caf - 2) * 8);
  perform public._upsert_auto_adjustment(p_uid, d, 'caffeine', v_oz, jsonb_build_object('servings', caf));

  return jsonb_build_object('ok', true, 'day', d);
end;
$$;

-- Insert/update/remove a single automatic adjustment, respecting a user's dismissal.
create or replace function public._upsert_auto_adjustment(p_uid uuid, p_day date, p_kind text, p_oz numeric, p_detail jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from daily_adjustments where user_id = p_uid and local_day = p_day and kind = p_kind
             and coalesce((detail->>'dismissed')::boolean, false)) then
    return;
  end if;
  if coalesce(p_oz, 0) <= 0 then
    delete from daily_adjustments where user_id = p_uid and local_day = p_day and kind = p_kind;
  else
    insert into daily_adjustments (user_id, local_day, kind, oz, detail, source)
    values (p_uid, p_day, p_kind, p_oz, p_detail, 'auto')
    on conflict (user_id, local_day, kind) where kind in ('recovery','catchup','caffeine')
    do update set oz = excluded.oz, detail = excluded.detail;
  end if;
end;
$$;

create or replace function public.refresh_my_goal()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.refresh_dynamic_goal(auth.uid());
end;
$$;

-- Dismiss an automatic adjustment (it stays at 0 for the day instead of being recreated).
create or replace function public.dismiss_adjustment(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and kind in ('recovery','catchup','caffeine');
  if found then return true; end if;
  -- Synced workouts: dismiss the same way so the next sync doesn't bring them back.
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and external_id is not null;
  if found then return true; end if;
  delete from daily_adjustments where id = p_id and user_id = auth.uid();
  return found;
end;
$$;

-- Synced workouts: don't let a re-sync undo a dismissal.
create or replace function public.keep_dismissed()
returns trigger language plpgsql as $$
begin
  if coalesce((old.detail->>'dismissed')::boolean, false) then
    new.oz := 0; new.detail := new.detail || '{"dismissed": true}'::jsonb;
  end if;
  return new;
end;
$$;
drop trigger if exists daily_adjustments_keep_dismissed on public.daily_adjustments;
create trigger daily_adjustments_keep_dismissed before update on public.daily_adjustments
  for each row execute function public.keep_dismissed();

create or replace function public.refresh_all_dynamic_goals()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; u uuid;
begin
  for u in select id from profiles where last_active_at > now() - interval '14 days' loop
    perform public.refresh_dynamic_goal(u); n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.refresh_dynamic_goal(uuid) from public, anon, authenticated;
revoke all on function public._upsert_auto_adjustment(uuid, date, text, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.refresh_all_dynamic_goals() from public, anon, authenticated;
revoke all on function public.get_health_connections() from public, anon;
revoke all on function public.create_apple_ingest_token() from public, anon;
revoke all on function public.disconnect_health(text) from public, anon;
revoke all on function public.refresh_my_goal() from public, anon;
revoke all on function public.dismiss_adjustment(uuid) from public, anon;
grant execute on function public.get_health_connections() to authenticated;
grant execute on function public.create_apple_ingest_token() to authenticated;
grant execute on function public.disconnect_health(text) to authenticated;
grant execute on function public.refresh_my_goal() to authenticated;
grant execute on function public.dismiss_adjustment(uuid) to authenticated;

-- Hourly: sync connected wearables (edge function) and refresh everyone's automatic adjustments.
select cron.unschedule('health-sync') where exists (select 1 from cron.job where jobname = 'health-sync');
select cron.schedule('health-sync', '7 * * * *', $cron$
  select net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/health-sync',
    headers := jsonb_build_object('Content-Type','application/json','x-coach-secret',(select value from public.app_secrets where key='coach_cron_secret')),
    body := '{"action":"cron"}'::jsonb, timeout_milliseconds := 60000);
  select public.refresh_all_dynamic_goals();
$cron$);

grant execute on function public.refresh_dynamic_goal(uuid) to service_role;
grant execute on function public._upsert_auto_adjustment(uuid, date, text, numeric, jsonb) to service_role;
grant all on public.health_connections, public.health_oauth_states, public.health_workouts, public.health_daily to service_role;
