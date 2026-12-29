-- 0086: pg_timezone_names reads the whole tz database (about 0.5 s per call). Validate by trying the zone instead,
-- and return early when nothing changes (the common case: every app open). Bodies copied from live.
create or replace function public.is_valid_tz(p text)
returns boolean language plpgsql stable set search_path = public as $$
begin
  if p is null or length(p) > 64 or p !~ '^[A-Za-z]+(/[A-Za-z0-9_+\-]+)*$' then return false; end if;
  perform now() at time zone p;
  return true;
exception when others then
  return false;
end $$;

CREATE OR REPLACE FUNCTION public.set_my_timezone(p_tz text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from profiles where id = auth.uid() and timezone = p_tz) then return true; end if;
  if not public.is_valid_tz(p_tz) then return false; end if;
  update profiles set timezone = p_tz where id = auth.uid() and timezone is distinct from p_tz;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_profile_timezone()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.timezone is distinct from old.timezone
     and not public.is_valid_tz(new.timezone) then
    new.timezone := coalesce(old.timezone, 'America/New_York');
  end if;
  return new;
end;
$function$;
