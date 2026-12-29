-- 0137a follow-up: oz challenge ceilings also ignore 'apple' adjustments (exercise minutes are client-asserted).
-- Body copied from live; only the oz branch's source filter changes.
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
