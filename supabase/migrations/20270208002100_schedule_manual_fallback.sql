-- 0053: manual wake/bed times. Without a wearable (and as the wearable fallback) get_my_schedule now uses the
-- caller's tracker_settings.wake_time / sleep_time instead of fixed 7:00 / 23:00. Everyone has the 07:00/23:00
-- column defaults today, so the returned values are unchanged until a user edits them. Adds 'manual': true
-- when there is no wearable. bed_minute keeps the 960..2160 contract (sleep before 16:00 = after midnight).
create or replace function public.get_my_schedule()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone user_tz(uid))::date;
  w int; usual_w int; b int; src text; n int;
  mw int := 420; mb int := 1380; st time; wt time;
begin
  if uid is null then return null; end if;
  select wake_time, sleep_time into wt, st from tracker_settings where id = uid;
  if wt is not null then mw := extract(hour from wt)::int * 60 + extract(minute from wt)::int; end if;
  if st is not null then
    mb := extract(hour from st)::int * 60 + extract(minute from st)::int;
    if mb < 960 then mb := mb + 1440; end if;
  end if;
  select provider into src from health_connections where user_id = uid order by provider = 'whoop' desc limit 1;
  if src is null then
    return jsonb_build_object('source', null, 'wake_minute', mw, 'bed_minute', mb, 'tailored', false, 'manual', true);
  end if;
  select wake_minute into w from health_daily where user_id = uid and local_day = today and wake_minute is not null order by provider = 'whoop' desc limit 1;
  select percentile_disc(0.5) within group (order by wake_minute), count(*) into usual_w, n
    from health_daily where user_id = uid and local_day between today - 14 and today - 1 and wake_minute is not null;
  select percentile_disc(0.5) within group (order by bed_minute) into b
    from health_daily where user_id = uid and local_day between today - 13 and today and bed_minute is not null;
  return jsonb_build_object(
    'source', src,
    'woke_today', w is not null,
    'wake_minute', coalesce(w, usual_w, mw),
    'bed_minute', coalesce(b, mb),
    'usual_wake_minute', usual_w,
    'nights', coalesce(n, 0),
    'tailored', w is not null or b is not null);
end;
$function$;
