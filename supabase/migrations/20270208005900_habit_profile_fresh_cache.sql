-- 0107: get_habit_profile also recomputes while the profile is still 'learning' (cheap: few entries), and on the
-- first call of each local day, not only after 12 hours. Otherwise a 3rd logged day keeps showing "Log on 1 more day",
-- or a reset account keeps showing old insights, for up to 12 hours. Same signature and output.
create or replace function public.get_habit_profile()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  rec habit_profiles%rowtype;
  tz text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into rec from habit_profiles where user_id = uid;
  tz := public.user_tz(uid);
  if not found
     or rec.computed_at < now() - interval '12 hours'
     or coalesce(rec.profile->>'status', '') = 'learning'
     or rec.computed_at < (date_trunc('day', now() at time zone tz) at time zone tz) then
    return public.refresh_habit_profile(uid) || jsonb_build_object('computed_at', now());
  end if;
  return rec.profile || jsonb_build_object('computed_at', rec.computed_at);
end;
$function$;
