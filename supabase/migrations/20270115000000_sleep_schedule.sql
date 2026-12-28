-- Wake/bed times from wearables, used to tailor the daily hydration plan.
-- wake_minute: minutes after local midnight the user woke on local_day.
-- bed_minute: minutes after local midnight of the evening before local_day (values >= 1440 mean after midnight).
alter table public.health_daily add column if not exists wake_minute int check (wake_minute between 0 and 1439);
alter table public.health_daily add column if not exists bed_minute int check (bed_minute between 960 and 2160);

-- Plan schedule: wearable-derived if available, otherwise the fixed 7 AM – 11 PM default.
create or replace function public.get_my_schedule()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone user_tz(uid))::date;
  w int; usual_w int; b int; src text; n int;
begin
  if uid is null then return null; end if;
  select provider into src from health_connections where user_id = uid order by provider = 'whoop' desc limit 1;
  if src is null then
    return jsonb_build_object('source', null, 'wake_minute', 420, 'bed_minute', 1380, 'tailored', false);
  end if;
  select wake_minute into w from health_daily where user_id = uid and local_day = today and wake_minute is not null order by provider = 'whoop' desc limit 1;
  select percentile_disc(0.5) within group (order by wake_minute), count(*) into usual_w, n
    from health_daily where user_id = uid and local_day between today - 14 and today - 1 and wake_minute is not null;
  select percentile_disc(0.5) within group (order by bed_minute) into b
    from health_daily where user_id = uid and local_day between today - 13 and today and bed_minute is not null;
  return jsonb_build_object(
    'source', src,
    'woke_today', w is not null,
    'wake_minute', coalesce(w, usual_w, 420),
    'bed_minute', coalesce(b, 1380),
    'usual_wake_minute', usual_w,
    'nights', coalesce(n, 0),
    'tailored', w is not null or b is not null);
end;
$$;
grant execute on function public.get_my_schedule() to authenticated;
