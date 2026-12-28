-- Sauna and steam room sessions get their own research-based rates instead of strain-based workout rates.
-- Dry sauna: ~0.72 kg sweat per 45 min of heat (~0.96 kg/h); steam room about half (0.36 kg / 45 min)
--   (Pilch et al., Biol Sport 2014, PMC4042662; typical range 0.6-1.0 kg/h, Podstawski et al.).
-- Replace ~1.25x what was lost -> dry sauna 10 oz per 15 min, steam room 5 oz per 15 min, capped at 48 oz per session.
create or replace function public.activity_oz(p_sport text, p_minutes numeric, p_intensity text)
returns numeric language sql immutable as $$
  select case
    when p_sport ~* 'steam' then least(48, round(p_minutes / 15.0 * 5))
    when p_sport ~* 'sauna' then least(48, round(p_minutes / 15.0 * 10))
    else least(64, round(p_minutes / 30.0 * case p_intensity when 'light' then 8 when 'hard' then 16 else 12 end))
  end
$$;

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
    v_oz := public.activity_oz(v_detail->>'activity', p_value, v_detail->>'intensity');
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
