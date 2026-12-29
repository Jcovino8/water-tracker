-- 0066a follow-up: users with no coach_settings row got no server quiet hours, while the app shows them the
-- 21:30-08:00 default as active. A missing row now uses the column defaults. A row with null or equal times still
-- means "off". Grants are unchanged (create or replace keeps service_role-only execute).
CREATE OR REPLACE FUNCTION public.in_quiet_hours(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (select cs.quiet_start is not null and cs.quiet_end is not null and cs.quiet_start <> cs.quiet_end
            and public.coach_in_window((now() at time zone public.user_tz(p_uid))::time, cs.quiet_start, cs.quiet_end)
       from coach_settings cs where cs.user_id = p_uid),
    p_uid is not null and exists (select 1 from auth.users where id = p_uid)
      and public.coach_in_window((now() at time zone public.user_tz(p_uid))::time, time '21:30', time '08:00'))
$function$;
