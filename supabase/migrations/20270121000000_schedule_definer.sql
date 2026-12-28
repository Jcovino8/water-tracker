-- get_my_schedule must see health_connections, which is locked down (holds OAuth tokens) for
-- the authenticated role. Run it as definer; it only ever reads the caller's own rows via auth.uid().
alter function public.get_my_schedule() security definer;
alter function public.get_my_schedule() set search_path = public;
