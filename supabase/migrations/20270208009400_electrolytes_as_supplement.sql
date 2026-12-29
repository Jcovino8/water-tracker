-- Electrolytes are a supplement like any other: picked in Profile, addable to any log, counted in stats and reminders.
-- The key stays 'electrolyte_mix' so existing logs keep working. set_entry_electrolytes stays for older app versions.
create or replace function public.supplement_label(p_key text) returns text language sql immutable as $$
  select case p_key when 'electrolyte_mix' then 'Electrolytes'
    when 'creatine' then 'Creatine' when 'greens' then 'Greens' when 'reds' then 'Reds'
    when 'collagen' then 'Collagen' when 'fiber' then 'Fiber' when 'magnesium' then 'Magnesium'
    when 'vitamin_c' then 'Vitamin C' when 'pre_workout' then 'Pre-workout' when 'protein' then 'Protein' end
$$;

create or replace function public.get_supplements_today() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct a.addition_type), '{}') from water_entry_additions a join water_entries e on e.id = a.water_entry_id
   where a.user_id = auth.uid()
     and (e.created_at at time zone public.user_tz(auth.uid()))::date = (now() at time zone public.user_tz(auth.uid()))::date
$$;

create or replace function public.get_supplement_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  with z as (select public.user_tz(auth.uid()) tz),
  l as (
    select a.addition_type k, (e.created_at at time zone z.tz) lt
    from water_entry_additions a join water_entries e on e.id = a.water_entry_id, z
    where a.user_id = auth.uid() and e.created_at > now() - interval '30 days'
  ), firsts as (select k, lt::date d, min(lt) lt from l group by 1, 2)
  select coalesce(jsonb_object_agg(k, jsonb_build_object(
    'usual_minute', case when n >= 3 then usual end,
    'days_14', d14, 'today', today)), '{}'::jsonb)
  from (
    select f.k, count(*) n,
      round(percentile_cont(0.5) within group (order by extract(hour from f.lt) * 60 + extract(minute from f.lt)))::int usual,
      count(*) filter (where f.d > (now() at time zone (select tz from z))::date - 14) d14,
      bool_or(f.d = (now() at time zone (select tz from z))::date) today
    from firsts f group by f.k
  ) s;
$$;

-- No water-only rule: supplements can go on any drink (replaces 20270128000000).
drop trigger if exists electrolytes_water_only on public.water_entry_additions;
drop function if exists public.electrolytes_water_only();
