-- Base goal from drinks only, per National Academies adequate intake minus the ~20% from food:
-- ~100 oz for men, ~75 oz for women (90 oz when not specified). Coffee no longer raises the goal
-- (it hydrates about like water; Killer 2014).

create or replace function public.default_goal_oz(p_gender text)
returns int language sql immutable as $$
  select case p_gender when 'male' then 100 when 'female' then 75 else 90 end;
$$;

alter table public.tracker_settings alter column daily_goal_oz set default 90;

-- New accounts: pick the base from the profile's sex at signup.
create or replace function public.tracker_settings_default_goal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.daily_goal_oz is null or new.daily_goal_oz = 90 then
    new.daily_goal_oz := public.default_goal_oz((select gender from profiles where id = new.id));
  end if;
  return new;
end;
$$;
revoke all on function public.tracker_settings_default_goal() from public, anon, authenticated;
drop trigger if exists tracker_settings_default_goal on public.tracker_settings;
create trigger tracker_settings_default_goal before insert on public.tracker_settings
  for each row execute function public.tracker_settings_default_goal();

-- Existing accounts still on the old 128 oz default move to the new base.
update public.tracker_settings t set daily_goal_oz = public.default_goal_oz(p.gender), updated_at = now()
  from public.profiles p where p.id = t.id and t.daily_goal_oz = 128;

-- Remove the caffeine goal bump from the dynamic goal and clear today's caffeine adjustments.
do $$
declare def text := pg_get_functiondef('public.refresh_dynamic_goal(uuid)'::regprocedure);
begin
  if position('-- 4) Caffeine' in def) > 0 then
    def := regexp_replace(def, '-- 4\) Caffeine.*?(return jsonb_build_object\(''ok'', true)', '\1');
    execute def;
  end if;
end $$;
delete from public.daily_adjustments where kind = 'caffeine' and local_day >= current_date - 1;
select public.refresh_dynamic_goal(id) from auth.users;
