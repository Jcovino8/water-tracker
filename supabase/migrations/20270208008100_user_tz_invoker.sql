-- 0169: user_tz(uuid) was SECURITY DEFINER and callable by authenticated, so any signed-in user could read any
-- user's timezone by uuid. Invoker rights: definer callers (get_group, get_crew, crons) still see everyone, and
-- invoker callers (guard triggers, tally_day/tally_today, get_hydration_overview) only pass the caller's own id,
-- which profiles RLS allows. A stranger's uuid now gets the default zone. Signature and grants are unchanged.
create or replace function public.user_tz(p_uid uuid)
returns text language sql stable security invoker set search_path = public as $$
  select coalesce((select p.timezone from profiles p where p.id = p_uid), 'America/New_York')
$$;
