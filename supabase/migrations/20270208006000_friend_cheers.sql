-- 0044: positive one-tap social action. A friend who hit today's goal can be cheered once per sender per
-- friend-local day. Same guard style as nudge_friend; quiet hours / no device -> stored as delivered so it
-- stays in-app only. Additive: new functions only.
create or replace function public.cheer_friend(p_friend uuid)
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
  shares boolean;
  oz numeric;
  goal numeric;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtext('cheer:' || uid::text || ':' || p_friend::text));
  if p_friend = uid or not public.are_friends(uid, p_friend) then
    return jsonb_build_object('ok', false, 'error', 'You can only cheer friends.');
  end if;
  select friends_can_view_summary into shares from profiles where id = p_friend;
  if not coalesce(shares, false) then
    return jsonb_build_object('ok', false, 'error', 'They keep their totals private.');
  end if;
  if exists (select 1 from coach_notifications where user_id = p_friend and sender_id = uid and kind = 'cheer' and local_day = nl::date) then
    return jsonb_build_object('ok', false, 'error', 'You already cheered them today.');
  end if;
  select coalesce(sum(amount_oz), 0) into oz from water_entries where user_id = p_friend and local_day = nl::date;
  select public.goal_on(p_friend, nl::date, coalesce((select daily_goal_oz from tracker_settings where id = p_friend), 128))
         + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = p_friend and a.local_day = nl::date), 0)
    into goal;
  if oz < goal then
    return jsonb_build_object('ok', false, 'error', 'They haven''t hit today''s goal yet.');
  end if;
  hold := not exists (select 1 from push_subscriptions where user_id = p_friend)
          or coalesce(public.in_quiet_hours(p_friend), false);
  select display_name into me from profiles where id = uid;
  insert into coach_notifications (user_id, sender_id, kind, title, body, url, local_day, delivered)
  values (p_friend, uid, 'cheer', coalesce(me, 'A friend') || ' cheered your goal',
          'Nice work today. Keep the streak going.', '/social', nl::date,
          case when hold then 1 else 0 end)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$function$;

-- Friends the caller has already cheered on each friend's local today (drives the "Cheered" state).
create or replace function public.get_my_cheers_today()
returns uuid[]
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(array_agg(distinct n.user_id), '{}')
  from coach_notifications n
  where n.sender_id = auth.uid() and n.kind = 'cheer'
    and n.local_day = (now() at time zone public.user_tz(n.user_id))::date;
$function$;

revoke all on function public.cheer_friend(uuid) from public, anon;
grant execute on function public.cheer_friend(uuid) to authenticated;
revoke all on function public.get_my_cheers_today() from public, anon;
grant execute on function public.get_my_cheers_today() to authenticated;
