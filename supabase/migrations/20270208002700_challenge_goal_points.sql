-- 0059: "Goal points" challenge metric. Score = sum over days of least(100, round(100 * day_oz / day_goal)),
-- with the same per-day goal (goal_on + adjustments) the other metrics use. Additive: the metric check gets wider,
-- and existing 'oz' / 'goal_days' rows and branches are unchanged. Bodies were copied from live with pg_get_functiondef.
alter table public.challenges drop constraint challenges_metric_check;
alter table public.challenges add constraint challenges_metric_check check (metric = any (array['oz'::text, 'goal_days'::text, 'goal_pct'::text]));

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
  ),
  scores as (
    select mi.id as cid, cm.user_id, cm.status,
      case when mi.metric = 'oz' then
        -- Each day counts only up to that day's goal, so out-drinking the goal can't win (0078).
        coalesce((select sum(least(x.oz, public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                        + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0)))
                  from (select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      when mi.metric = 'goal_pct' then
        -- Goal points (0059): up to 100 a day for reaching your own goal, so different goals compete fairly.
        coalesce((select sum(least(100, round(100 * x.oz / nullif(public.goal_on(cm.user_id, x.d, coalesce((select daily_goal_oz from tracker_settings t where t.id = cm.user_id), 128))
                      + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = cm.user_id and a.local_day = x.d), 0), 0))))
                  from (select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
                        from water_entries e where e.user_id = cm.user_id and e.created_at >= mi.starts_at and e.created_at < mi.ends_at
                        group by 1) x), 0)
      else
        (select count(*) from (
           select public.tally_day_in(e.created_at, public.user_tz(cm.user_id)) as d, sum(e.amount_oz) as oz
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
      from scores s join profiles p on p.id = s.user_id where s.cid = mi.id)
  ) order by mi.ends_at <= now(), mi.ends_at), '[]'::jsonb) into res
  from mine mi;
  return res;
end;
$function$;
