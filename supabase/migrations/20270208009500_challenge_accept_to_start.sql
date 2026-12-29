-- A challenge starts when the first invited friend accepts, not when it's sent.
-- While pending, ends_at is when the invite expires (7 days). `days` is the length to run once accepted.
alter table public.challenges add column if not exists pending boolean not null default false;
alter table public.challenges add column if not exists days integer;

-- Running challenges nobody has accepted yet go back to waiting; their invite expires when they would have ended.
update public.challenges c
   set pending = true,
       days = (select d from unnest(array[3, 7, 14, 30]) d order by abs(d - extract(epoch from (c.ends_at - c.starts_at)) / 86400), d limit 1)
 where c.ends_at > now() and not c.pending
   and not exists (select 1 from public.challenge_members m where m.challenge_id = c.id and m.user_id <> c.creator_id and m.status = 'joined');

CREATE OR REPLACE FUNCTION public.create_challenge(p_name text, p_metric text, p_days integer, p_friend_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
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

  insert into challenges (creator_id, name, metric, starts_at, ends_at, pending, days)
  -- Waits for the first friend to accept; respond_challenge sets the real dates. Until then ends_at is the invite's expiry.
  values (uid, left(trim(p_name), 40), p_metric, now(), now() + interval '7 days', true, p_days)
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

create or replace function public.respond_challenge(p_challenge_id uuid, p_accept boolean)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare c challenges; ok boolean;
begin
  -- Locked so two friends accepting at once start it only once.
  select * into c from challenges where id = p_challenge_id and ends_at > now() for update;
  if not found then return false; end if;
  update challenge_members set status = case when p_accept then 'joined' else 'declined' end, responded_at = now()
  where challenge_id = p_challenge_id and user_id = auth.uid() and status = 'invited';
  ok := found;
  if ok and p_accept and c.pending then
    -- Starts now, so earlier drinks don't count (0082), and ends at a midnight in the creator's time zone.
    update challenges set pending = false, starts_at = now(),
      ends_at = ((now() at time zone public.user_tz(c.creator_id))::date + coalesce(c.days, 7))::timestamp at time zone public.user_tz(c.creator_id)
    where id = c.id;
  end if;
  return ok;
end;
$function$;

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
      and not (c.pending and c.ends_at <= now()) -- nobody accepted in time
  ),
  scores as (
    select mi.id as cid, cm.user_id, cm.status,
      case when mi.pending then 0 -- not started, so nothing counts yet
      when mi.metric = 'oz' then
        -- Each day counts only up to that day's goal, so out-drinking the goal can't win (0078). Only server-sourced
        -- adjustments (wearable workouts, recovery, catch-up) raise that ceiling; self-declared heat/alcohol/caffeine
        -- would let a player claim +48 oz a day and drink to it (0137a). Apple workout minutes are sent by the device
        -- (Health or the Shortcut), so they don't count either; Whoop comes from the server-side OAuth sync.
        coalesce((select sum(least(x.oz, public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d and a.source not in ('manual', 'apple')), 0)))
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
    'is_creator', mi.creator_id = uid, 'my_status', mi.my_status, 'finished', mi.ends_at <= now(), 'pending', mi.pending, 'days', mi.days,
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
        and n.kind not in ('report','group_message','friend_request','friend_accepted','group_invite','challenge_invite')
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
