-- 0051: one-off coach reminders ("Remind me at 3 PM"). Additive: new table + functions; coach_claim_notifications
-- gains a new first branch (body copied from live, 0069 per-user wrapper kept) and excludes kind 'once' from the
-- automatic reminders' daily cap and spacing.
create table if not exists public.coach_reminders_once (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  fire_at timestamptz not null,
  note text check (char_length(note) <= 80),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists coach_reminders_once_due_idx on public.coach_reminders_once (fire_at) where sent_at is null;
create index if not exists coach_reminders_once_user_idx on public.coach_reminders_once (user_id, fire_at);
alter table public.coach_reminders_once enable row level security;
create policy coach_reminders_once_select_own on public.coach_reminders_once for select to authenticated using ((select auth.uid()) = user_id);
create policy coach_reminders_once_delete_own on public.coach_reminders_once for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.coach_reminders_once from anon;
revoke insert, update on public.coach_reminders_once from authenticated;
grant select, delete on public.coach_reminders_once to authenticated;

-- Insert path (coach-chat set_reminder, service role on behalf of p_uid; or the user directly with p_uid null).
create or replace function public.add_coach_reminder(p_fire_at timestamptz, p_note text default null, p_uid uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := coalesce(case when auth.role() = 'service_role' then p_uid end, auth.uid());
  n text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]+', ' ', 'g')), 80), '');
  rid uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_fire_at is null or p_fire_at < now() - interval '1 minute' then
    return jsonb_build_object('ok', false, 'error', 'past', 'message', 'That time has already passed.');
  end if;
  if p_fire_at > now() + interval '7 days' then
    return jsonb_build_object('ok', false, 'error', 'too_far', 'message', 'Reminders can be up to a week ahead.');
  end if;
  perform pg_advisory_xact_lock(hashtext('once:' || uid::text));
  if (select count(*) from coach_reminders_once where user_id = uid and sent_at is null and fire_at > now() - interval '12 hours') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'limit', 'message', 'You already have 3 reminders scheduled.');
  end if;
  insert into coach_reminders_once (user_id, fire_at, note) values (uid, greatest(p_fire_at, now()), n) returning id into rid;
  return jsonb_build_object('ok', true, 'id', rid, 'fire_at', greatest(p_fire_at, now()),
    'has_push', exists (select 1 from push_subscriptions where user_id = uid));
end;
$function$;
revoke all on function public.add_coach_reminder(timestamptz, text, uuid) from public, anon;
grant execute on function public.add_coach_reminder(timestamptz, text, uuid) to authenticated, service_role;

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
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message', 'once')) as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message', 'once')) as last_sent,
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
