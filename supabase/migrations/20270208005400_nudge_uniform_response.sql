-- 0118: nudge_friend no longer tells the sender whether the friend is in quiet hours or has push turned on.
-- Those answers let a friend map someone's sleep schedule by probing. Now every allowed nudge is inserted
-- and returns ok. If the friend is in quiet hours or has no push subscription, the row is stored with
-- delivered = 1, so coach-push's nudge action finds nothing to deliver and no push goes out (it stays
-- in-app only). Quiet-hours nudges still count toward the 12-hour per-sender limit and the daily max.
-- Backward compatible: same signature and return shape, and the live coach-push needs no change.
create or replace function public.nudge_friend(p_friend uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  nl timestamp := now() at time zone public.user_tz(p_friend);
  me text;
  nid uuid;
  hold boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.are_friends(uid, p_friend) then return jsonb_build_object('ok', false, 'error', 'You can only nudge friends.'); end if;
  if exists (select 1 from coach_notifications where user_id = p_friend and sender_id = uid and kind = 'nudge' and sent_at > now() - interval '12 hours') then
    return jsonb_build_object('ok', false, 'error', 'You already nudged them recently.');
  end if;
  if (select count(*) from coach_notifications where user_id = p_friend and kind = 'nudge' and local_day = nl::date) >= 3 then
    return jsonb_build_object('ok', false, 'error', 'They''ve had enough nudges today.');
  end if;
  hold := not exists (select 1 from push_subscriptions where user_id = p_friend)
          or coalesce(public.in_quiet_hours(p_friend), false);
  select display_name into me from profiles where id = uid;
  insert into coach_notifications (user_id, sender_id, kind, title, body, url, local_day, delivered)
  values (p_friend, uid, 'nudge', coalesce(me, 'A friend') || ' nudged you',
          'Time for some water. Log a drink and stay on the leaderboard.', '/social', nl::date,
          case when hold then 1 else 0 end)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$function$;
