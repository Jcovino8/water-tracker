-- 0066a: social pushes (chat, joins, invites, friend requests) ignored the recipient's quiet hours.
-- coach-push's "notify" action asks this before sending; the coach_notifications row stays for in-app history.
create or replace function public.in_quiet_hours(p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from coach_settings cs
                  where cs.user_id = p_uid and cs.quiet_start is not null and cs.quiet_end is not null
                    and cs.quiet_start <> cs.quiet_end
                    and public.coach_in_window((now() at time zone public.user_tz(p_uid))::time, cs.quiet_start, cs.quiet_end))
$$;
revoke all on function public.in_quiet_hours(uuid) from public, anon, authenticated;
grant execute on function public.in_quiet_hours(uuid) to service_role;
