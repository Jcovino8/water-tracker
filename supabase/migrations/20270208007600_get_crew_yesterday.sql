-- 0149: Crew "Yesterday · n of m hit their goal" strip for the empty morning board.
-- Additive. Same people and visibility as get_crew (you + accepted friends; friends only when they share summaries),
-- each on their own local yesterday. Returns goal-hit and when, never amounts.
create or replace function public.get_crew_yesterday()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return coalesce((
    with people0 as (
      select uid as user_id
      union
      select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from friendships f where f.status = 'accepted' and uid in (f.requester_id, f.addressee_id)
    ),
    people as (
      select p0.user_id, z.tz, (now() at time zone z.tz)::date - 1 as day
      from people0 p0
      join profiles pr on pr.id = p0.user_id and (pr.id = uid or pr.friends_can_view_summary)
      cross join lateral (select public.user_tz(p0.user_id) as tz) z
    ),
    goals as (
      select p.user_id, p.tz, p.day,
             public.goal_on(p.user_id, p.day, coalesce(ts.daily_goal_oz, 128))
               + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = p.user_id and a.local_day = p.day), 0) as goal
      from people p left join tracker_settings ts on ts.id = p.user_id
    ),
    running as (
      select g.user_id, g.goal, e.created_at,
             sum(e.amount_oz) over (partition by g.user_id order by e.created_at, e.id) as cum
      from goals g join water_entries e on e.user_id = g.user_id
       and e.created_at >= (g.day::timestamp at time zone g.tz) - interval '1 day'
       and e.local_day = g.day
    ),
    hits as (
      select user_id, min(created_at) as hit_at from running where goal > 0 and cum >= goal group by 1
    )
    select jsonb_agg(jsonb_build_object('id', g.user_id, 'hit', h.hit_at is not null, 'hit_at', h.hit_at)
                     order by h.hit_at nulls last)
    from goals g left join hits h on h.user_id = g.user_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_crew_yesterday() from public, anon;
grant execute on function public.get_crew_yesterday() to authenticated;
