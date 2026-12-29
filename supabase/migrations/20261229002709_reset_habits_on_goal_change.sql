-- Recovered from production (supabase_migrations.schema_migrations version 20261229002709) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create or replace function public.reset_habits_on_goal_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.daily_goal_oz is distinct from old.daily_goal_oz then delete from habit_profiles where user_id = new.id; end if;
  return new;
end $$;
drop trigger if exists tracker_settings_reset_habits on public.tracker_settings;
create trigger tracker_settings_reset_habits after update of daily_goal_oz on public.tracker_settings for each row execute function public.reset_habits_on_goal_change();
delete from habit_profiles where user_id in (select id from auth.users where email like '%@fathom.app');
