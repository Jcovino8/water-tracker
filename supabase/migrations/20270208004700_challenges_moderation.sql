-- 0082: challenges were left out of moderation and blocking.
--  - Suspended users can't create, invite to, or join challenges (block_suspended_writes on challenges and challenge_members).
--  - block_user removes each side from the other's challenges; get_challenges hides blocked people in shared ones.
--  - leave_challenge: a creator leaving hands the challenge to a joined member (or just leaves a finished one);
--    it only cancels when nobody else has joined.
--  - create_challenge starts at now() instead of today's local midnight (no head start from earlier logs).
-- Bodies copied from live pg_get_functiondef; only the marked parts change.

CREATE OR REPLACE FUNCTION public.block_suspended_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_suspended(auth.uid()) then return new; end if;
  -- Each branch reads only its own table's columns (plpgsql resolves NEW fields per statement).
  if tg_table_name = 'group_messages' then
    if new.kind is distinct from 'text' then return new; end if;
  elsif tg_table_name = 'coach_notifications' then
    if new.kind is distinct from 'nudge' or new.sender_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'friendships' then
    if new.status is distinct from 'pending' or new.requester_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'profiles' then
    if new.display_name is not distinct from old.display_name and new.bio is not distinct from old.bio
       and new.avatar_url is not distinct from old.avatar_url and new.username is not distinct from old.username then return new; end if;
  elsif tg_table_name = 'challenge_members' then
    -- Declining or leaving stays allowed; joining or inviting does not (0082).
    if tg_op = 'UPDATE' and new.status is distinct from 'joined' then return new; end if;
  elsif tg_table_name = 'social_groups' and tg_op = 'UPDATE' then
    if new.name is not distinct from old.name and new.description is not distinct from old.description
       and new.photo_url is not distinct from old.photo_url then return new; end if;
  end if;
  raise exception 'Your account is suspended for breaking the community rules.' using errcode = '42501';
end $function$;

CREATE OR REPLACE FUNCTION public.block_user(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null or p_user is null or p_user = auth.uid() then raise exception 'Invalid user'; end if;
  insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  delete from friendships where (requester_id = auth.uid() and addressee_id = p_user) or (requester_id = p_user and addressee_id = auth.uid());
  update group_invites set status = 'declined', responded_at = now()
   where status = 'pending' and ((inviter_id = auth.uid() and invitee_id = p_user) or (inviter_id = p_user and invitee_id = auth.uid()));
  -- Each side leaves the other's challenges (0082). Shared third-party challenges hide them via get_challenges.
  delete from challenge_members cm using challenges c
   where c.id = cm.challenge_id
     and ((c.creator_id = auth.uid() and cm.user_id = p_user) or (c.creator_id = p_user and cm.user_id = auth.uid()));
end $function$;

CREATE OR REPLACE FUNCTION public.get_challenges()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        -- Each day counts only up to that day's goal, so out-drinking the goal can't win (0078).
        coalesce((select sum(least(x.oz, public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0)))
                  from (select e.local_day as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      when mi.metric = 'goal_pct' then
        -- Goal points (0059): up to 100 a day for reaching your own goal, so different goals compete fairly.
        coalesce((select sum(least(100, round(100 * x.oz / nullif(public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                      + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0), 0))))
                  from (select e.local_day as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      else
        (select count(*) from (
           select e.local_day as d, sum(e.amount_oz) as oz
           from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
           group by 1) x
         where x.oz >= public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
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
      from scores s join profiles p on p.id = s.user_id where s.cid = mi.id
        and not exists (select 1 from user_blocks b
                         where (b.blocker_id = uid and b.blocked_id = s.user_id) or (b.blocker_id = s.user_id and b.blocked_id = uid)))
  ) order by mi.ends_at <= now(), mi.ends_at), '[]'::jsonb) into res
  from mine mi;
  return res;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_challenge(p_name text, p_metric text, p_days integer, p_friend_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if p_metric not in ('oz', 'goal_days', 'goal_pct') then return jsonb_build_object('ok', false, 'error', 'Pick a challenge type.'); end if;
  if p_days not in (3, 7, 14, 30) then return jsonb_build_object('ok', false, 'error', 'Pick 3, 7, 14 or 30 days.'); end if;
  if coalesce(array_length(p_friend_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'Invite at least one friend.'); end if;
  if array_length(p_friend_ids, 1) > 20 then return jsonb_build_object('ok', false, 'error', 'Up to 20 friends per challenge.'); end if;
  if (select count(*) from challenges c where c.creator_id = uid and c.ends_at > now()) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'You can run up to 5 challenges at once.');
  end if;

  insert into challenges (creator_id, name, metric, starts_at, ends_at)
  -- Starts now, not at today's midnight, so drinks logged before the challenge existed don't count (0082).
  values (uid, left(trim(p_name), 40), p_metric, now(), (start_day + p_days)::timestamp at time zone tz)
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
$function$;

CREATE OR REPLACE FUNCTION public.leave_challenge(p_challenge_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record; heir uuid;
begin
  select * into c from challenges where id = p_challenge_id and creator_id = auth.uid();
  if found then
    -- The creator can't wipe everyone's results (0082): hand off while others are in it, keep finished results,
    -- and only cancel a challenge nobody else has joined yet.
    select user_id into heir from challenge_members
     where challenge_id = p_challenge_id and user_id <> auth.uid() and status = 'joined'
     order by responded_at nulls last, user_id limit 1;
    if heir is null and c.ends_at > now() then
      delete from challenges where id = p_challenge_id;
      return found;
    end if;
    if heir is not null then update challenges set creator_id = heir where id = p_challenge_id; end if;
  end if;
  delete from challenge_members where challenge_id = p_challenge_id and user_id = auth.uid();
  return found;
end;
$function$;


drop trigger if exists block_suspended_writes on public.challenges;
create trigger block_suspended_writes before insert on public.challenges
  for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.challenge_members;
create trigger block_suspended_writes before insert or update of status on public.challenge_members
  for each row execute function public.block_suspended_writes();
