-- 0176: a chosen goal of exactly 90 oz was treated as "unset" and replaced with the body default, including
-- through saveSettings' upsert (EXCLUDED carries the BEFORE INSERT change). "Unset" now means null only.
-- handle_new_user omits the column, so it still gets the personalized default; demo_restore passes its saved goal.
alter table public.tracker_settings alter column daily_goal_oz drop default;

create or replace function public.tracker_settings_default_goal()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.daily_goal_oz is null then
    select public.default_goal_oz(gender, height_inches, weight_lbs) into new.daily_goal_oz from profiles where id = new.id;
    new.daily_goal_oz := coalesce(new.daily_goal_oz, 90);
  end if;
  return new;
end;
$function$;
