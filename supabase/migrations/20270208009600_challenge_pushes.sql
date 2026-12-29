-- Phone pushes when someone challenges you and when a friend accepts your challenge.
-- Same rules as friend and group pushes: needs a registered device, silent in quiet hours (coach-push),
-- and they don't count toward the coach's daily reminder limit.
create or replace function public.notify_challenge_change()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
    ti := who || ' challenged you';
    bo := format('%s, %s days. It starts when you accept.', c.name, coalesce(c.days, 7));
  else
    ti := who || ' accepted your challenge';
    -- Still pending here means this acceptance is the one that starts it (respond_challenge clears it next).
    bo := case when c.pending then c.name || ' is on. The clock starts now.' else 'They just joined ' || c.name || '.' end;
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
revoke execute on function public.notify_challenge_change() from public, anon, authenticated;

drop trigger if exists notify_challenge_change on public.challenge_members;
create trigger notify_challenge_change after insert or update of status on public.challenge_members
  for each row execute function public.notify_challenge_change();

-- The bell already builds its own challenge rows, so the push rows stay out of it.
CREATE OR REPLACE FUNCTION public.get_inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); seen timestamptz; items jsonb;
begin
  if me is null then return jsonb_build_object('items','[]'::jsonb,'unread',0); end if;
  select inbox_seen_at into seen from profiles where id = me;
  with blocked as (
    select blocked_id as uid from user_blocks where blocker_id = me
    union select blocker_id from user_blocks where blocked_id = me
  ), raw as (
    select 'friend_request' kind, f.id::text ref, f.requester_id actor, null::text title, null::text body, null::text url, f.created_at at, true actionable
      from friendships f where f.addressee_id = me and f.status = 'pending'
    union all
    select 'friend_accepted', f.id::text, f.addressee_id, null, null, null, coalesce(f.updated_at, f.created_at), false
      from friendships f where f.requester_id = me and f.status = 'accepted' and coalesce(f.updated_at, f.created_at) > now() - interval '30 days'
    union all
    select 'group_invite', i.id::text, i.inviter_id, g.name, null, null, i.created_at, true
      from group_invites i join social_groups g on g.id = i.group_id where i.invitee_id = me and i.status = 'pending'
    union all
    select 'challenge_invite', c.id::text, c.creator_id, c.name, null, '/social?tab=challenges', c.created_at, true
      from challenge_members m join challenges c on c.id = m.challenge_id
      where m.user_id = me and m.status = 'invited' and c.ends_at > now() and c.creator_id <> me
    union all
    select 'challenge_accepted', c.id::text || ':' || m.user_id::text, m.user_id, 'Challenge accepted', c.name, '/social?tab=challenges', m.responded_at, false
      from challenge_members m join challenges c on c.id = m.challenge_id
      where c.creator_id = me and m.user_id <> me and m.status = 'joined' and m.responded_at > now() - interval '30 days'
    union all
    select 'group_message', g.id::text,
           (select gm.user_id from group_messages gm where gm.group_id = g.id and gm.created_at > m.last_read_at and gm.user_id is distinct from me order by gm.created_at desc limit 1),
           g.name, u.n || case when u.n = 1 then ' new message' else ' new messages' end, '/groups/' || g.id || '?tab=chat', u.last_at, false
      from social_group_members m join social_groups g on g.id = m.group_id
      cross join lateral (select count(*) n, max(gm.created_at) last_at from group_messages gm
                          where gm.group_id = g.id and gm.created_at > m.last_read_at and gm.user_id is distinct from me
                            and not exists (select 1 from user_blocks b where b.blocker_id = me and b.blocked_id = gm.user_id)) u
      where m.user_id = me and u.n > 0
    union all
    select n.kind, n.id::text, n.sender_id, n.title, n.body, n.url, n.sent_at, false
      from coach_notifications n where n.user_id = me and n.sent_at > now() - interval '30 days'
        and n.kind not in ('report','group_message','friend_request','friend_accepted','group_invite','challenge_invite','challenge_accepted')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', r.kind, 'ref', r.ref, 'title', r.title, 'body', r.body, 'url', r.url, 'at', r.at, 'actionable', r.actionable,
      'actor', case when p.id is null then null else jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.username, 'A friend'), 'avatar_url', p.avatar_url) end,
      'unread', seen is null or r.at > seen
    ) order by r.at desc), '[]'::jsonb) into items
  from (select * from raw where actor is null or actor not in (select uid from blocked) order by at desc limit 50) r
  left join profiles p on p.id = r.actor;
  return jsonb_build_object('items', items, 'unread', (select count(*) from jsonb_array_elements(items) e where (e->>'unread')::boolean));
end $function$;

-- Challenge pushes don't use up the coach's daily limit or spacing.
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
      k := 'test'; ti := 'Coach reminders are on';
      bo := 'This is what a nudge looks like. You''ll only hear from me when it actually helps.'; u := '/';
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
          bo := 'Nothing logged yet today. A glass now sets the tone for the whole day.'; u := '/';
        elsif slump is not null and extract(hour from t)::int = slump and deficit > 0 and not 'slump' = any(kinds) then
          k := 'slump'; ti := 'Your dry spell is starting';
          bo := format('You usually go quiet from %s. Finish your bottle before it hits.', to_char(make_time(slump, 0, 0), 'FMHH12 AM'));
          u := '/';
        elsif day_min >= sleep_min - 150 and r.today_oz < r.goal * 0.35 and not 'fill_in' = any(kinds)
              and exists (select 1 from water_entries we where we.user_id = r.uid and we.created_at < now() - interval '2 days') then
          k := 'fill_in';
          ti := case when r.today_oz = 0 then 'Did you forget to log today?' else format('Only %s oz logged today', round(r.today_oz)) end;
          bo := 'Tell the coach roughly what you drank and it''ll fill in your day for you.';
          u := '/coach?fill=today';
        elsif streak >= 2 and day_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          -- Near bedtime, only suggest volume when one small bottle closes the gap (0078).
          if r.goal - r.today_oz <= least(r.bottle, 24) then
            k := 'streak'; ti := format('Keep your %s-day streak', streak);
            bo := format('%s oz to go before bed. One more bottle gets you there.', round(r.goal - r.today_oz));
          else
            k := 'streak'; ti := format('Your %s-day streak', streak);
            bo := 'Log what you''ve had today. If you''re short, tomorrow''s a fresh start.';
          end if;
          u := '/';
        elsif deficit >= r.bottle and since_drink > interval '90 minutes' and coalesce(array_length(array_positions(kinds, 'behind'), 1), 0) < 2 then
          k := 'behind'; ti := format('%s oz behind pace', round(deficit));
          bo := format('It''s been %s since your last drink. Time for a refill.',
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
