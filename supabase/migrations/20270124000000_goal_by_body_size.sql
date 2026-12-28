-- Scale the base goal by body size: reference bodies 5'10" 175 lb (men, 100 oz), 5'4" 145 lb
-- (women, 75 oz), 5'7" 160 lb (unspecified, 90 oz). Ratio = sqrt(height*weight / ref), the
-- body-surface-area ratio, clamped to 0.8–1.25, rounded to 5 oz. Mirrors defaultGoalOz in lib/tally.ts.
create or replace function public.default_goal_oz(p_gender text, p_height numeric default null, p_weight numeric default null)
returns int language sql immutable as $$
  with r as (
    select case p_gender when 'male' then 100 when 'female' then 75 else 90 end as base,
           case p_gender when 'male' then 70 when 'female' then 64 else 67 end as rh,
           case p_gender when 'male' then 175 when 'female' then 145 else 160 end as rw
  )
  select (round(base * least(1.25, greatest(0.8, sqrt(
            (case when p_height between 36 and 107 then p_height else rh end)
          * (case when p_weight between 60 and 700 then p_weight else rw end) / (rh * rw)::numeric
         ))) / 5) * 5)::int from r;
$$;
drop function if exists public.default_goal_oz(text);

create or replace function public.tracker_settings_default_goal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.daily_goal_oz is null or new.daily_goal_oz = 90 then
    select public.default_goal_oz(gender, height_inches, weight_lbs) into new.daily_goal_oz from profiles where id = new.id;
    new.daily_goal_oz := coalesce(new.daily_goal_oz, 90);
  end if;
  return new;
end;
$$;

-- Accounts still on the plain sex-based default get re-personalized.
update public.tracker_settings t
   set daily_goal_oz = public.default_goal_oz(p.gender, p.height_inches, p.weight_lbs), updated_at = now()
  from public.profiles p
 where p.id = t.id and t.daily_goal_oz = case p.gender when 'male' then 100 when 'female' then 75 else 90 end;
select public.refresh_dynamic_goal(id) from auth.users;
