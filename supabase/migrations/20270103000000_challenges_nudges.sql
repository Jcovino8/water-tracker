-- Friend challenges, friend nudges, and a guard on back-dated manual entries.

-- ---------------------------------------------------------------- entry guard
-- Offline logs carry their original time; allow up to 72h back, reject future times.
create or replace function public.guard_water_entry_time()
returns trigger language plpgsql as $$
begin
  if new.created_at is null then new.created_at := now(); end if;
  if new.source = 'manual' and (new.created_at < now() - interval '72 hours' or new.created_at > now() + interval '10 minutes') then
    raise exception 'Entry time is out of range' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists water_entries_time_guard on public.water_entries;
create trigger water_entries_time_guard before insert on public.water_entries
  for each row execute function public.guard_water_entry_time();

-- ---------------------------------------------------------------- challenges
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(name) between 2 and 40),
  metric text not null check (metric in ('oz', 'goal_days')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined', 'declined')),
  responded_at timestamptz,
  primary key (challenge_id, user_id)
);
create index if not exists challenge_members_user_idx on public.challenge_members (user_id);
alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;
-- All reads/writes go through the RPCs below.
revoke all on public.challenges, public.challenge_members from anon, authenticated;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where status = 'accepted'
                 and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a)))
$$;
revoke all on function public.are_friends(uuid, uuid) from public, anon, authenticated;

create or replace function public.create_challenge(p_name text, p_metric text, p_days int, p_friend_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tz text := public.user_tz(auth.uid());
  start_day date := (now() at time zone public.user_tz(auth.uid()))::date;
  cid uuid;
  f uuid;
  invited int := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'Give it a name.'); end if;
  if p_metric not in ('oz', 'goal_days') then return jsonb_build_object('ok', false, 'error', 'Pick a challenge type.'); end if;
  if p_days not in (3, 7, 14, 30) then return jsonb_build_object('ok', false, 'error', 'Pick 3, 7, 14 or 30 days.'); end if;
  if coalesce(array_length(p_friend_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'Invite at least one friend.'); end if;
  if array_length(p_friend_ids, 1) > 20 then return jsonb_build_object('ok', false, 'error', 'Up to 20 friends per challenge.'); end if;
  if (select count(*) from challenges c where c.creator_id = uid and c.ends_at > now()) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'You can run up to 5 challenges at once.');
  end if;

  insert into challenges (creator_id, name, metric, starts_at, ends_at)
  values (uid, left(trim(p_name), 40), p_metric, start_day::timestamp at time zone tz, (start_day + p_days)::timestamp at time zone tz)
  returning id into cid;
  insert into challenge_members (challenge_id, user_id, status, responded_at) values (cid, uid, 'joined', now());
  foreach f in array p_friend_ids loop
    if f <> uid and public.are_friends(uid, f) then
      insert into challenge_members (challenge_id, user_id) values (cid, f) on conflict do nothing;
      invited := invited + 1;
    end if;
  end loop;
  if invited = 0 then
    delete from challenges where id = cid;
    return jsonb_build_object('ok', false, 'error', 'You can only invite friends.');
  end if;
  return jsonb_build_object('ok', true, 'id', cid, 'invited', invited);
end;
$$;

create or replace function public.respond_challenge(p_challenge_id uuid, p_accept boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update challenge_members set status = case when p_accept then 'joined' else 'declined' end, responded_at = now()
  where challenge_id = p_challenge_id and user_id = auth.uid() and status = 'invited'
    and exists (select 1 from challenges c where c.id = p_challenge_id and c.ends_at > now());
  return found;
end;
$$;

create or replace function public.leave_challenge(p_challenge_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from challenges where id = p_challenge_id and creator_id = auth.uid()) then
    delete from challenges where id = p_challenge_id; -- creator leaving cancels it
  else
    delete from challenge_members where challenge_id = p_challenge_id and user_id = auth.uid();
  end if;
  return found;
end;
$$;

-- Active + recently finished (7 days) challenges the caller is part of, with standings.
create or replace function public.get_challenges()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  with mine as (
    select c.*, m.status as my_status from challenges c
    join challenge_members m on m.challenge_id = c.id and m.user_id = uid
    where c.ends_at > now() - interval '7 days' and m.status <> 'declined'
  ),
  scores as (
    select mi.id as cid, cm.user_id, cm.status,
      case when mi.metric = 'oz' then
        coalesce((select sum(e.amount_oz) from water_entries e where e.user_id = cm.user_id
                  and e.created_at >= mi.starts_at and e.created_at < mi.ends_at), 0)
      else
        (select count(*) from (
           select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
           from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
           group by 1) x
         where x.oz >= coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128)
                      + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0))
      end as score
    from mine mi join challenge_members cm on cm.challenge_id = mi.id and cm.status <> 'declined'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', mi.id, 'name', mi.name, 'metric', mi.metric, 'starts_at', mi.starts_at, 'ends_at', mi.ends_at,
    'is_creator', mi.creator_id = uid, 'my_status', mi.my_status, 'finished', mi.ends_at <= now(),
    'creator_name', (select display_name from profiles where id = mi.creator_id),
    'standings', (select jsonb_agg(jsonb_build_object(
        'id', s.user_id, 'display_name', p.display_name, 'username', p.username, 'avatar_url', p.avatar_url,
        'is_me', s.user_id = uid, 'status', s.status, 'score', case when s.status = 'joined' then round(s.score, 1) end)
        order by (s.status = 'joined') desc, s.score desc, p.display_name)
      from scores s join profiles p on p.id = s.user_id where s.cid = mi.id)
  ) order by mi.ends_at <= now(), mi.ends_at), '[]'::jsonb) into res
  from mine mi;
  return res;
end;
$$;

revoke all on function public.create_challenge(text, text, int, uuid[]) from public, anon;
revoke all on function public.respond_challenge(uuid, boolean) from public, anon;
revoke all on function public.leave_challenge(uuid) from public, anon;
revoke all on function public.get_challenges() from public, anon;
grant execute on function public.create_challenge(text, text, int, uuid[]) to authenticated;
grant execute on function public.respond_challenge(uuid, boolean) to authenticated;
grant execute on function public.leave_challenge(uuid) to authenticated;
grant execute on function public.get_challenges() to authenticated;

-- ---------------------------------------------------------------- nudges
alter table public.coach_notifications add column if not exists sender_id uuid references auth.users (id) on delete set null;

-- Queues a nudge for a friend (1 per friend per 12h, respects their quiet hours).
-- Returns the notification id; the client then asks coach-push to deliver it.
create or replace function public.nudge_friend(p_friend uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tz text := public.user_tz(p_friend);
  nl timestamp := now() at time zone public.user_tz(p_friend);
  cs coach_settings%rowtype;
  me text;
  nid uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.are_friends(uid, p_friend) then return jsonb_build_object('ok', false, 'error', 'You can only nudge friends.'); end if;
  if not exists (select 1 from push_subscriptions where user_id = p_friend) then
    return jsonb_build_object('ok', false, 'error', 'They haven''t turned on notifications yet.');
  end if;
  select * into cs from coach_settings where user_id = p_friend;
  if found and public.coach_in_window(nl::time, cs.quiet_start, cs.quiet_end) then
    return jsonb_build_object('ok', false, 'error', 'They''re in quiet hours. Try again later.');
  end if;
  if exists (select 1 from coach_notifications where user_id = p_friend and sender_id = uid and kind = 'nudge' and sent_at > now() - interval '12 hours') then
    return jsonb_build_object('ok', false, 'error', 'You already nudged them recently.');
  end if;
  if (select count(*) from coach_notifications where user_id = p_friend and kind = 'nudge' and local_day = nl::date) >= 3 then
    return jsonb_build_object('ok', false, 'error', 'They''ve had enough nudges today.');
  end if;
  select display_name into me from profiles where id = uid;
  insert into coach_notifications (user_id, sender_id, kind, title, body, url, local_day)
  values (p_friend, uid, 'nudge', coalesce(me, 'A friend') || ' nudged you',
          'Time for some water. Log a drink and stay on the leaderboard.', '/social', nl::date)
  returning id into nid;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$$;
revoke all on function public.nudge_friend(uuid) from public, anon;
grant execute on function public.nudge_friend(uuid) to authenticated;

-- Nudges and tests don't count toward the coach's daily cap or spacing.
create or replace function public.coach_claim_notifications(p_force_user uuid default null)
returns table (user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  t time;
  now_min int;
  today date;
  r record;
  k text; ti text; bo text; u text;
begin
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
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind not in ('test', 'nudge')) as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind not in ('test', 'nudge')) as last_sent,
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

      declare
        expected numeric := r.goal * coach_expected_fraction(now_min, r.wake, r.sleep);
        deficit numeric := expected - r.today_oz;
        since_drink interval := now() - coalesce(r.last_drink, now() - interval '1 day');
        streak int := coalesce((public.get_hydration_overview_for(r.uid)->>'current_streak')::int, 0);
        slump int := (r.hp->>'slump_start_hour')::int;
        kinds text[] := coalesce(r.kinds, '{}');
        wake_min int := extract(hour from r.wake) * 60 + extract(minute from r.wake);
        sleep_min int := extract(hour from r.sleep) * 60 + extract(minute from r.sleep);
      begin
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
        elsif streak >= 2 and now_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          k := 'streak'; ti := format('Keep your %s-day streak', streak);
          bo := format('%s oz to go before bed. %s', round(r.goal - r.today_oz),
                case when r.goal - r.today_oz <= r.bottle then 'One more bottle gets you there.'
                     else format('That''s about %s bottles.', ceil((r.goal - r.today_oz) / r.bottle)) end); u := '/';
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
  end loop;
end;
$$;
