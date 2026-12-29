-- 0051: add_coach_reminder also reports when the time falls in quiet hours (quiet_until). Body from 006200 (mine, this session).
create or replace function public.add_coach_reminder(p_fire_at timestamptz, p_note text default null, p_uid uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := coalesce(case when auth.role() = 'service_role' then p_uid end, auth.uid());
  n text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]+', ' ', 'g')), 80), '');
  rid uuid;
  qs time; qe time; lt time;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_fire_at is null or p_fire_at < now() - interval '1 minute' then
    return jsonb_build_object('ok', false, 'error', 'past', 'message', 'That time has already passed.');
  end if;
  if p_fire_at > now() + interval '7 days' then
    return jsonb_build_object('ok', false, 'error', 'too_far', 'message', 'Reminders can be up to a week ahead.');
  end if;
  perform pg_advisory_xact_lock(hashtext('once:' || uid::text));
  if (select count(*) from coach_reminders_once where user_id = uid and sent_at is null and fire_at > now() - interval '12 hours') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'limit', 'message', 'You already have 3 reminders scheduled.');
  end if;
  insert into coach_reminders_once (user_id, fire_at, note) values (uid, greatest(p_fire_at, now()), n) returning id into rid;
  select cs.quiet_start, cs.quiet_end into qs, qe from coach_settings cs where cs.user_id = uid;
  lt := (greatest(p_fire_at, now()) at time zone public.user_tz(uid))::time;
  return jsonb_build_object('ok', true, 'id', rid, 'fire_at', greatest(p_fire_at, now()),
    'has_push', exists (select 1 from push_subscriptions where user_id = uid),
    -- Falls inside quiet hours: the claim holds it until they end, so the coach can say so (0051).
    'quiet_until', case when qs is not null and qe is not null and qs <> qe and public.coach_in_window(lt, qs, qe)
                        then to_char(qe, 'FMHH12:MI AM') end);
end;
$function$;
