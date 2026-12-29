-- Notifications read as one bold subject and one short line, so they fit without wrapping. Copy only; no logic changes.

CREATE OR REPLACE FUNCTION public.notify_friendship_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  target uuid; sender uuid; k text; ti text; bo text; sender_name text; nid uuid;
begin
  if new.status = 'pending' and (tg_op = 'INSERT' or old.status is distinct from 'pending' or old.requester_id <> new.requester_id) then
    target := new.addressee_id; sender := new.requester_id; k := 'friend_request';
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    target := new.requester_id; sender := new.addressee_id; k := 'friend_accepted';
  else
    return new;
  end if;
  -- Only users with a registered device; at most one per sender/kind per day.
  if not exists (select 1 from push_subscriptions where user_id = target) then return new; end if;
  if exists (select 1 from coach_notifications where user_id = target and sender_id = sender and kind = k and sent_at > now() - interval '24 hours') then return new; end if;

  select coalesce(nullif(display_name, ''), username, 'Someone') into sender_name from profiles where id = sender;
  sender_name := left(coalesce(sender_name, 'Someone'), 40);
  if k = 'friend_request' then
    ti := 'New friend request'; bo := format('%s wants to be friends.', sender_name);
  else
    ti := 'Friend request accepted'; bo := format('You and %s are now friends.', sender_name);
  end if;

  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (target, k, ti, bo, '/social', (now() at time zone public.user_tz(target))::date, sender)
  returning id into nid;

  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid),
    timeout_milliseconds := 10000);
  return new;
exception when others then
  -- Never block the friendship change because a notification failed.
  raise warning 'friend notification failed: %', sqlerrm;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_group_join()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare who text; gname text; m record; nid uuid;
  secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  if new.role = 'owner' then return new; end if; -- group creation, nobody to tell
  select coalesce(nullif(display_name, ''), username, 'Someone') into who from profiles where id = new.user_id;
  select name into gname from social_groups where id = new.group_id;
  for m in
    select sm.user_id from social_group_members sm
     where sm.group_id = new.group_id and sm.user_id <> new.user_id
       and exists (select 1 from push_subscriptions ps where ps.user_id = sm.user_id)
       and not exists (select 1 from user_blocks b
                        where (b.blocker_id = sm.user_id and b.blocked_id = new.user_id)
                           or (b.blocker_id = new.user_id and b.blocked_id = sm.user_id))
  loop
    insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
    values (m.user_id, 'group_join', left(coalesce(gname, 'Your group'), 60),
            format('%s joined the group.', left(coalesce(who, 'Someone'), 40)),
            '/groups/' || new.group_id, (now() at time zone public.user_tz(m.user_id))::date, new.user_id)
    returning id into nid;
    perform net.http_post(
      url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', secret),
      body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  end loop;
  return new;
exception when others then
  raise warning 'group join notification failed: %', sqlerrm;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_group_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare nid uuid; who text; gname text;
begin
  if new.status <> 'pending' then return new; end if;
  if not exists (select 1 from push_subscriptions where user_id = new.invitee_id) then return new; end if;
  select coalesce(nullif(display_name, ''), username, 'A friend') into who from profiles where id = new.inviter_id;
  select name into gname from social_groups where id = new.group_id;
  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (new.invitee_id, 'group_invite', 'Group invite', format('%s invited you to %s.', left(coalesce(who, 'A friend'), 40), left(coalesce(gname, 'a group'), 40)),
          '/social?tab=groups', (now() at time zone public.user_tz(new.invitee_id))::date, new.inviter_id)
  returning id into nid;
  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'group invite notification failed: %', sqlerrm;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_challenge_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c challenges; target uuid; sender uuid; k text; ti text; bo text; who text; nid uuid;
begin
  select * into c from challenges where id = new.challenge_id;
  if not found then return new; end if;
  if tg_op = 'INSERT' and new.status = 'invited' then
    target := new.user_id; sender := c.creator_id; k := 'challenge_invite';
  elsif tg_op = 'UPDATE' and old.status = 'invited' and new.status = 'joined' then
    target := c.creator_id; sender := new.user_id; k := 'challenge_accepted';
  else
    return new;
  end if;
  if target = sender or not exists (select 1 from push_subscriptions where user_id = target) then return new; end if;
  if exists (select 1 from user_blocks b where (b.blocker_id = target and b.blocked_id = sender) or (b.blocker_id = sender and b.blocked_id = target)) then return new; end if;
  -- Sending and canceling over and over can't spam someone: one invite push per sender every 10 minutes. The bell still shows them all.
  if k = 'challenge_invite' and exists (select 1 from coach_notifications where user_id = target and sender_id = sender and kind = k and sent_at > now() - interval '10 minutes') then return new; end if;

  select left(coalesce(nullif(display_name, ''), username, 'A friend'), 40) into who from profiles where id = sender;
  who := coalesce(who, 'A friend');
  if k = 'challenge_invite' then
    ti := 'New challenge';
    bo := format('%s wants a %s-day race.', who, coalesce(c.days, 7));
  else
    ti := 'Challenge accepted';
    -- Still pending here means this acceptance is the one that starts it (respond_challenge clears it next).
    bo := case when c.pending then who || ' is in. The race is on.' else who || ' joined ' || c.name || '.' end;
  end if;

  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (target, k, ti, bo, '/social?tab=challenges', (now() at time zone public.user_tz(target))::date, sender)
  returning id into nid;
  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  -- Never block the challenge because a notification failed.
  raise warning 'challenge notification failed: %', sqlerrm;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.nudge_friend(p_friend uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  nl timestamp := now() at time zone public.user_tz(p_friend);
  me text;
  nid uuid;
  hold boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- Serialize nudges to one recipient so the 12h and daily checks can't both pass under parallel calls (0121).
  perform pg_advisory_xact_lock(hashtext('nudge:' || p_friend::text));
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
          'Time for some water.', '/social', nl::date,
          case when hold then 1 else 0 end)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$function$;

CREATE OR REPLACE FUNCTION public.cheer_friend(p_friend uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
          'Nice work today.', '/social', nl::date,
          case when hold then 1 else 0 end)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$function$;

CREATE OR REPLACE FUNCTION public.coach_claim_notifications(p_force_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  t time;
  now_min int;
  today date;
  r record;
  k text; ti text; bo text; u text;
begin
  -- One-off reminders the user asked the coach for (0051). They skip the automatic-reminder guards (window,
  -- daily cap, spacing, the enabled switch) but wait out quiet hours, and need a device. Claimed atomically.
  if p_force_user is null then
    for r in
      update coach_reminders_once o set sent_at = now()
      where o.id in (select o2.id from coach_reminders_once o2
                     where o2.sent_at is null and o2.fire_at <= now() and o2.fire_at > now() - interval '12 hours'
                       and exists (select 1 from push_subscriptions ps where ps.user_id = o2.user_id)
                       and not public.in_quiet_hours(o2.user_id)
                     for update skip locked)
      returning o.user_id as uid, coalesce(nullif(o.note, ''), 'Time for some water.') as msg
    loop
      begin
        insert into coach_notifications (user_id, kind, title, body, url, local_day)
        values (r.uid, 'once', 'Reminder from your coach', r.msg, '/', (now() at time zone public.user_tz(r.uid))::date);
        user_id := r.uid; title := 'Reminder from your coach'; body := r.msg; url := '/'; tag := 'tally-once';
        return next;
      exception when others then
        raise warning 'coach_claim_notifications one-off skipped user %: %', r.uid, sqlerrm;
      end;
    end loop;
  end if;

  for r in
    select cs.user_id as uid, cs.max_per_day, cs.quiet_start, cs.quiet_end,
           coalesce(ts.daily_goal_oz, 128) + coalesce((select sum(da.oz) from daily_adjustments da where da.user_id = cs.user_id and da.local_day = n.nl::date), 0) as goal,
           n.nl as now_local, coalesce(ts.bottle_size_oz, 25) as bottle,
           coalesce(ts.wake_time, '07:00') as wake, coalesce(ts.sleep_time, '23:00') as sleep,
           coalesce(pr.display_name, 'there') as name,
           hp.profile as hp,
           coalesce((select sum(amount_oz) from water_entries we where we.user_id = cs.user_id
                     and we.created_at >= ((n.nl::date)::timestamp at time zone z.tz)), 0) as today_oz,
           (select max(created_at) from water_entries we where we.user_id = cs.user_id) as last_drink,
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message', 'challenge_invite', 'challenge_accepted', 'once')) as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message', 'challenge_invite', 'challenge_accepted', 'once')) as last_sent,
           (select array_agg(kind) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date) as kinds
    from coach_settings cs
    cross join lateral (select public.user_tz(cs.user_id) as tz) z
    cross join lateral (select (now() at time zone z.tz) as nl) n
    left join tracker_settings ts on ts.id = cs.user_id
    left join profiles pr on pr.id = cs.user_id
    left join habit_profiles hp on hp.user_id = cs.user_id
    where (p_force_user is null and cs.enabled or cs.user_id = p_force_user)
      and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
  loop
    begin
    k := null;
    t := r.now_local::time;
    now_min := extract(hour from r.now_local) * 60 + extract(minute from r.now_local);
    today := r.now_local::date;
    if p_force_user is not null then
      k := 'test'; ti := 'Reminders are on';
      bo := 'This is what a nudge looks like.'; u := '/';
    else
      -- Global guards: quiet hours, awake window, daily cap, 90-minute spacing.
      continue when coach_in_window(t, r.quiet_start, r.quiet_end);
      continue when not coach_in_window(t, r.wake, (r.sleep - interval '30 minutes')::time);
      continue when r.sent_today >= r.max_per_day;
      continue when r.last_sent is not null and r.last_sent > now() - interval '90 minutes';
      -- After midnight but before wake (a late bedtime), today's totals, kinds and cap have already rolled over
      -- to the new calendar day, so any nudge would be wrong ("Did you forget to log today?"). Stay quiet.
      continue when (extract(hour from t) * 60 + extract(minute from t))::int
                    < (extract(hour from r.wake) * 60 + extract(minute from r.wake))::int;

      declare
        expected numeric := r.goal * coach_expected_fraction(now_min, r.wake, r.sleep);
        deficit numeric := expected - r.today_oz;
        since_drink interval := now() - coalesce(r.last_drink, now() - interval '1 day');
        streak int := coalesce((public.get_hydration_overview_for(r.uid)->>'current_streak')::int, 0);
        slump int := (r.hp->>'slump_start_hour')::int;
        kinds text[] := coalesce(r.kinds, '{}');
        wake_min int := extract(hour from r.wake) * 60 + extract(minute from r.wake);
        sleep_min int := extract(hour from r.sleep) * 60 + extract(minute from r.sleep);
        day_min int := now_min; -- minutes since wake-day midnight; runs past 1440 after midnight
      begin
        -- Bedtimes after midnight (e.g. 00:30): put bed and "now" on the same wake-day clock, as coach_expected_fraction does.
        if sleep_min <= wake_min then sleep_min := sleep_min + 1440; end if;
        if now_min < wake_min then day_min := now_min + 1440; end if;
        if r.today_oz >= r.goal then
          if not 'goal_hit' = any(kinds) and r.last_drink > now() - interval '45 minutes' then
            k := 'goal_hit'; ti := 'Goal crushed';
            bo := format('%s oz today. %s', round(r.today_oz),
                  case when streak >= 2 then format('That''s %s days in a row.', streak) else 'Nice work.' end);
            u := '/';
          end if;
        elsif r.today_oz = 0 and now_min >= wake_min + 75 and not 'kickoff' = any(kinds) then
          k := 'kickoff'; ti := 'Start strong';
          bo := 'Nothing logged yet. Have a glass now.'; u := '/';
        elsif slump is not null and extract(hour from t)::int = slump and deficit > 0 and not 'slump' = any(kinds) then
          k := 'slump'; ti := 'Your dry spell is starting';
          bo := format('You usually go quiet around %s.', to_char(make_time(slump, 0, 0), 'FMHH12 AM'));
          u := '/';
        elsif day_min >= sleep_min - 150 and r.today_oz < r.goal * 0.35 and not 'fill_in' = any(kinds)
              and exists (select 1 from water_entries we where we.user_id = r.uid and we.created_at < now() - interval '2 days') then
          k := 'fill_in';
          ti := case when r.today_oz = 0 then 'Did you forget to log today?' else format('Only %s oz logged today', round(r.today_oz)) end;
          bo := 'Tell your coach what you drank.';
          u := '/coach?fill=today';
        elsif streak >= 2 and day_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          -- Near bedtime, only suggest volume when one small bottle closes the gap (0078).
          if r.goal - r.today_oz <= least(r.bottle, 24) then
            k := 'streak'; ti := format('Keep your %s-day streak', streak);
            bo := format('%s oz to go before bed.', round(r.goal - r.today_oz));
          else
            k := 'streak'; ti := format('Your %s-day streak', streak);
            bo := 'Log what you''ve had today.';
          end if;
          u := '/';
        elsif deficit >= r.bottle and since_drink > interval '90 minutes' and coalesce(array_length(array_positions(kinds, 'behind'), 1), 0) < 2 then
          k := 'behind'; ti := format('%s oz behind pace', round(deficit));
          bo := format('It''s been %s since your last drink.',
                case when since_drink > interval '20 hours' then 'a while'
                     when since_drink >= interval '2 hours' then extract(hour from since_drink)::int || ' hours'
                     else '90 minutes' end);
          u := '/';
        end if;
      end;
    end if;

    if k is not null then
      insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, k, ti, bo, u, today);
      user_id := r.uid; title := ti; body := bo; url := u; tag := 'tally-' || k;
      return next;
    end if;
    exception when others then
      raise warning 'coach_claim_notifications skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_creatine_reminders()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r record; bo text; ti text;
begin
  for r in
    with base as (
      select cs.user_id uid, cs.quiet_start, cs.quiet_end, z.tz, (now() at time zone z.tz) nl, ts.supplements
      from coach_settings cs
      join tracker_settings ts on ts.id = cs.user_id and cardinality(ts.supplements) > 0
      cross join lateral (select public.user_tz(cs.user_id) tz) z
      where cs.enabled
        and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
        and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind in ('supplement', 'creatine')
                        and cn.local_day = (now() at time zone z.tz)::date)
    ), hist as (
      select b.uid, k, b.nl, b.quiet_start, b.quiet_end,
        (select percentile_cont(0.5) within group (order by m) from (
           select min(extract(hour from (e.created_at at time zone b.tz)) * 60 + extract(minute from (e.created_at at time zone b.tz))) m
           from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and e.created_at > now() - interval '30 days'
           group by (e.created_at at time zone b.tz)::date having true) x) usual,
        (select count(distinct (e.created_at at time zone b.tz)::date) from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and e.created_at > now() - interval '30 days') n,
        exists (select 1 from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and (e.created_at at time zone b.tz)::date = b.nl::date) done
      from base b, unnest(b.supplements) k
    )
    select distinct on (h.uid) h.uid, h.k, h.nl, h.quiet_start, h.quiet_end, h.usual
    from hist h
    where not h.done and h.n >= 3 and h.usual is not null
      and extract(hour from h.nl) * 60 + extract(minute from h.nl) between h.usual + 45 and h.usual + 180
    order by h.uid, h.usual
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    ti := public.supplement_label(r.k) || ' check';
    bo := 'You usually log it around ' || to_char(time '00:00' + make_interval(mins => r.usual::int), 'FMHH12:MI AM') || '.';
    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'supplement', ti, bo, '/', r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/'; tag := 'tally-supplement';
    return next;
    exception when others then
      raise warning 'claim_creatine_reminders skipped user %: %', r.uid, sqlerrm;
    end;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_weekly_reset_notifications()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  r record; g record; d jsonb; ranked jsonb; me int; n int; gap numeric; my_pct numeric; tied boolean; others_active int;
  best_rank int; best_name text; best_id uuid; best_gap numeric; best_n int; best_tied boolean;
  ti text; bo text;
begin
  for r in
    select cs.user_id as uid, cs.quiet_start, cs.quiet_end, n.nl
      from coach_settings cs
      cross join lateral (select (now() at time zone public.user_tz(cs.user_id)) as nl) n
     where cs.enabled
       and extract(isodow from n.nl) = 7 and n.nl::time >= '18:00' and n.nl::time < '21:00'
       and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
       and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind = 'weekly_reset' and cn.local_day = n.nl::date)
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    best_rank := null;
    -- Evaluate leaderboards as this user so privacy and ranking rules are identical to the app.
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    for g in
      select m.group_id from social_group_members m
       where m.user_id = r.uid and (select count(*) from social_group_members x where x.group_id = m.group_id) >= 2
    loop
      d := public.get_group(g.group_id, 'week');
      continue when d is null or d->'members' is null;
      select coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into ranked
        from jsonb_array_elements(d->'members') with ordinality as t(e, ord) where (e->>'visible')::boolean;
      n := jsonb_array_length(ranked);
      continue when n < 2;
      -- Competition rank by week pct, not array position (0148a): ties share a rank, and a week with nothing logged has no rank.
      select coalesce((e->>'pct')::numeric, 0) into my_pct from jsonb_array_elements(ranked) e where (e->>'is_me')::boolean limit 1;
      continue when my_pct is null or my_pct <= 0;
      select 1 + count(*) filter (where coalesce((e->>'pct')::numeric, 0) > my_pct),
             count(*) filter (where coalesce((e->>'pct')::numeric, 0) = my_pct and not coalesce((e->>'is_me')::boolean, false)) > 0,
             count(*) filter (where coalesce((e->>'pct')::numeric, 0) > 0 and not coalesce((e->>'is_me')::boolean, false))
        into me, tied, others_active
        from jsonb_array_elements(ranked) e;
      -- Being the only one who logged anything isn't a win worth a "#1" push.
      continue when others_active = 0;
      gap := case when me = 1 then my_pct - coalesce((select max(coalesce((e->>'pct')::numeric, 0)) from jsonb_array_elements(ranked) e
                                                        where coalesce((e->>'pct')::numeric, 0) < my_pct), 0)
                  else coalesce((select min(coalesce((e->>'pct')::numeric, 0)) from jsonb_array_elements(ranked) e
                                  where coalesce((e->>'pct')::numeric, 0) > my_pct), my_pct) - my_pct end;
      if tied then gap := 0; end if;
      -- Prefer the group where you're closest to moving up (or defending first).
      if best_rank is null or me < best_rank or (me = best_rank and gap < best_gap) then
        best_rank := me; best_name := d->'group'->>'name'; best_id := g.group_id; best_gap := gap; best_n := n; best_tied := tied;
      end if;
    end loop;
    perform set_config('request.jwt.claims', '', true);
    continue when best_rank is null;

    if best_rank = 1 then
      ti := format(case when best_tied then 'You''re tied for #1 in %s' else 'You''re #1 in %s' end, left(best_name, 40));
      bo := 'Leaderboards reset at midnight.';
    elsif best_rank <= 3 then
      ti := format(case when best_tied then 'Tied for #%s in %s' else '#%s in %s' end, best_rank, left(best_name, 40));
      bo := 'Leaderboards reset at midnight.';
    else
      ti := 'Leaderboards reset at midnight';
      bo := 'A fresh week starts tomorrow.';
    end if;

    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'weekly_reset', ti, bo, '/groups/' || best_id, r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/groups/' || best_id; tag := 'tally-weekly-reset';
    return next;
    exception when others then
      raise warning 'claim_weekly_reset_notifications skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;
