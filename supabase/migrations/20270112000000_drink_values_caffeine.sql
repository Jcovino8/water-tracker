-- Drinks, re-based on research: every non-alcoholic drink hydrates about like water at normal volumes
-- (Beverage Hydration Index, Maughan 2016; coffee: Killer 2014), so they count in full. Caffeine instead
-- raises the day's goal a little (see refresh_dynamic_goal).
create or replace function public.drink_factor(p_type text)
returns numeric language sql immutable as $$ select 1.0::numeric $$;

-- Re-credit past non-water drinks at full volume and recompute today's goals.
update public.water_entries set amount_oz = volume_oz
where drink_type <> 'water' and volume_oz is not null and amount_oz <> volume_oz;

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
  select base + coalesce(sum(oz), 0) into y_goal from daily_adjustments
    where user_id = p_uid and local_day = d - 1 and not coalesce((detail->>'dismissed')::boolean, false);
  v_oz := case when y_logs > 0 and y_oz < y_goal * 0.8 then least(16, greatest(4, round((y_goal - y_oz) * 0.25 / 4) * 4)) else 0 end;
  perform public._upsert_auto_adjustment(p_uid, d, 'catchup', v_oz, jsonb_build_object('yesterday_oz', round(y_oz), 'yesterday_goal', round(y_goal)));

  -- 4) Caffeine: moderate coffee hydrates about like water (Killer 2014; Maughan 2016), so drinks count
  --    in full, but caffeine has a mild diuretic effect. Offset it by raising today's goal by a share of
  --    each caffeinated drink's volume: coffee/energy 30%, tea 15%, soda 10% (max 32 oz).
  select count(*), coalesce(sum(coalesce(volume_oz, amount_oz) * case drink_type
           when 'coffee' then 0.30 when 'energy' then 0.30 when 'tea' then 0.15 when 'soda' then 0.10 else 0 end), 0)
    into caf, v_oz
    from water_entries
    where user_id = p_uid and drink_type in ('coffee','energy','tea','soda') and public.tally_day_in(created_at, tz) = d;
  v_oz := least(32, round(v_oz));
  perform public._upsert_auto_adjustment(p_uid, d, 'caffeine', v_oz, jsonb_build_object('servings', caf));

  return jsonb_build_object('ok', true, 'day', d);
end;
$function$
;

select public.refresh_dynamic_goal(id) from auth.users;

