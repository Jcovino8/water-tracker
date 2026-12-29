-- 0135: streak freezes caught up server-side.
-- Before: apply_streak_freeze() only looked at yesterday and only Today's mount called it, so a miss followed by an
-- NFC-only day, or two misses in a row, lost the streak with freezes still banked.
-- Now: _streak_freeze_catchup(uid) walks the last 14 days oldest first and freezes each missed day that
-- streak_freeze_state says is covered (run >= 3, banked >= 1); if a later miss can't be covered, that pass's freezes are undone. apply_streak_freeze() keeps its old contract
-- (applied/day/banked/reason) plus `days`. The first entry of a user's local day also runs the catch-up (trigger),
-- so NFC taps, quick actions, the coach and Health sync all count without opening Today.
-- Additive: same signature for apply_streak_freeze(); the new function is not callable by clients.

create or replace function public._streak_freeze_catchup(p_uid uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_today date;
  d date;
  v_goal numeric;
  oz numeric;
  st record;
  n int;
  applied date[] := '{}';
  v_banked int;
  v_last_reason text := 'met';
begin
  if p_uid is null then return jsonb_build_object('applied', false, 'reason', 'not_eligible'); end if;
  v_today := (now() at time zone public.user_tz(p_uid))::date;
  select coalesce(daily_goal_oz, 128) into v_goal from tracker_settings where id = p_uid;
  v_goal := coalesce(v_goal, 128);
  d := v_today - 14;
  while d < v_today loop
    if exists (select 1 from streak_freezes where user_id = p_uid and day = d) then
      v_last_reason := 'already';
    else
      select coalesce(sum(amount_oz), 0) into oz from water_entries where user_id = p_uid and local_day = d;
      if oz > 0 and oz >= public.goal_on(p_uid, d, v_goal)
          + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = p_uid and a.local_day = d), 0) then
        v_last_reason := 'met';
      else
        select * into st from public.streak_freeze_state(p_uid, d - 1);
        if st.run_goal_days >= 3 and st.banked >= 1 then
          insert into streak_freezes (user_id, day) values (p_uid, d) on conflict do nothing;
          get diagnostics n = row_count;
          if n > 0 then applied := applied || d; v_banked := st.banked - 1; end if;
          v_last_reason := 'already';
        else
          -- The streak breaks here anyway, so freezes spent earlier in this pass would cover nothing: undo them.
          if coalesce(array_length(applied, 1), 0) > 0 then
            delete from streak_freezes where user_id = p_uid and day = any(applied);
            applied := '{}';
          end if;
          v_last_reason := 'not_eligible';
        end if;
      end if;
    end if;
    d := d + 1;
  end loop;
  if coalesce(array_length(applied, 1), 0) > 0 then
    return jsonb_build_object('applied', true, 'day', applied[array_length(applied, 1)], 'days', to_jsonb(applied),
      'banked', v_banked);
  end if;
  -- Nothing new: report yesterday's state like the old function did.
  return jsonb_build_object('applied', false, 'day', v_today - 1, 'reason', v_last_reason, 'days', '[]'::jsonb);
end;
$function$;

revoke all on function public._streak_freeze_catchup(uuid) from public, anon, authenticated;

create or replace function public.apply_streak_freeze()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public._streak_freeze_catchup(uid);
end;
$function$;

-- First entry of the user's local day: catch up freezes. Never blocks the insert.
create or replace function public.streak_freeze_on_first_entry()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.user_id is null or new.local_day is null then return null; end if;
  if new.local_day <> (now() at time zone public.user_tz(new.user_id))::date then return null; end if;
  if exists (select 1 from water_entries where user_id = new.user_id and local_day = new.local_day and id <> new.id) then
    return null;
  end if;
  begin
    perform public._streak_freeze_catchup(new.user_id);
  exception when others then
    null;
  end;
  return null;
end;
$function$;

revoke all on function public.streak_freeze_on_first_entry() from public, anon, authenticated;

drop trigger if exists water_entries_zz_streak_freeze on public.water_entries;
create trigger water_entries_zz_streak_freeze after insert on public.water_entries
  for each row execute function public.streak_freeze_on_first_entry();
