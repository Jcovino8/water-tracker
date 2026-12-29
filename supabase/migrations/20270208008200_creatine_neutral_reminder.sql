-- 0164: the creatine push is a neutral reminder to record intake, with no streak or dosing nudge. Body only; the schedule is unchanged.
CREATE OR REPLACE FUNCTION public.claim_creatine_reminders()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r record; bo text;
begin
  for r in
    select cs.user_id as uid, cs.quiet_start, cs.quiet_end, n.nl, z.tz
      from coach_settings cs
      join tracker_settings ts on ts.id = cs.user_id and ts.takes_creatine
      cross join lateral (select public.user_tz(cs.user_id) as tz) z
      cross join lateral (select (now() at time zone z.tz) as nl) n
     where cs.enabled and n.nl::time >= '19:00' and n.nl::time < '21:00'
       and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
       and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind = 'creatine' and cn.local_day = n.nl::date)
       and not exists (select 1 from water_entry_additions a join water_entries e on e.id = a.water_entry_id
                        where a.user_id = cs.user_id and a.addition_type = 'creatine' and (e.created_at at time zone z.tz)::date = n.nl::date)
       -- Only nudge people who actually use the feature (logged creatine in the last 2 weeks).
       and exists (select 1 from water_entry_additions a where a.user_id = cs.user_id and a.addition_type = 'creatine' and a.created_at > now() - interval '14 days')
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    -- 0164: neutral reminder for every user, with no streak (guidelines 1.4.1 and 4.5.4).
    bo := 'Creatine reminder. Tap it in when you take it.';
    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'creatine', 'Creatine check', bo, '/', r.nl::date);
    user_id := r.uid; title := 'Creatine check'; body := bo; url := '/'; tag := 'tally-creatine';
    return next;
    exception when others then
      raise warning 'claim_creatine_reminders skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;
