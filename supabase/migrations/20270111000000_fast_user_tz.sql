-- Performance: user_tz() validated the zone against pg_timezone_names on every call, and it runs once
-- per row in day-bucketing queries (get_crew took ~5 s and hit statement timeouts). Validate once on
-- write instead, and make the read a plain indexed lookup.

create or replace function public.validate_profile_timezone()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.timezone is distinct from old.timezone
     and not exists (select 1 from pg_timezone_names where name = new.timezone) then
    new.timezone := coalesce(old.timezone, 'America/New_York');
  end if;
  return new;
end;
$$;
drop trigger if exists validate_profile_timezone on public.profiles;
create trigger validate_profile_timezone before update of timezone on public.profiles
  for each row execute function public.validate_profile_timezone();

-- Repair any invalid zones already stored.
update public.profiles set timezone = 'America/New_York'
where not exists (select 1 from pg_timezone_names z where z.name = profiles.timezone);

create or replace function public.user_tz(p_uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select p.timezone from profiles p where p.id = p_uid), 'America/New_York')
$$;
