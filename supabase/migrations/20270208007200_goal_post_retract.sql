-- 0145: undoing, deleting or editing down a log that crossed the daily goal retracts today's "hit their daily goal"
-- group post. Same total and goal as group_goal_hit_post, so a later real crossing posts again (its dedupe is per day).
-- Additive: a new AFTER DELETE / UPDATE trigger; the insert trigger is unchanged.

create or replace function public.group_goal_post_retract()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := old.user_id;
  v_tz text := public.user_tz(old.user_id);
  v_day date := public.tally_day_in(old.created_at, v_tz);
  v_goal numeric;
  v_total numeric;
begin
  if v_uid is null or v_day <> (now() at time zone v_tz)::date then return null; end if;
  if not exists (select 1 from group_messages where user_id = v_uid and kind = 'system'
                   and meta->>'type' = 'goal' and meta->>'day' = v_day::text) then
    return null;
  end if;
  select coalesce((select daily_goal_oz from tracker_settings where id = v_uid), 128)
       + coalesce((select sum(oz) from daily_adjustments where user_id = v_uid and local_day = v_day), 0)
    into v_goal;
  select coalesce(sum(amount_oz), 0) into v_total from water_entries
   where user_id = v_uid and public.tally_day_in(created_at, v_tz) = v_day;
  if v_total < v_goal then
    delete from group_messages
     where user_id = v_uid and kind = 'system' and meta->>'type' = 'goal' and meta->>'day' = v_day::text;
  end if;
  return null;
end;
$function$;

revoke all on function public.group_goal_post_retract() from public, anon, authenticated;

drop trigger if exists water_entries_goal_post_retract on public.water_entries;
create trigger water_entries_goal_post_retract after delete or update of amount_oz, created_at on public.water_entries
  for each row execute function public.group_goal_post_retract();
