-- 0182: trigger-only SECURITY DEFINER function; match repo convention (EXECUTE is checked at CREATE TRIGGER, not at fire time).
revoke execute on function public.group_message_cheers_fill() from public, anon, authenticated;
