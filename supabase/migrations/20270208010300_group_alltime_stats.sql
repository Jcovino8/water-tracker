-- All-time group stats (additive, read-only). Counts each visible member from the day they joined
-- (or the group was created) through their today. Hidden members are excluded, matching get_group.
create or replace function public.get_group_alltime(p_group_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;

  with g as (select id, created_at from social_groups where id = p_group_id),
  mem as (
    select m.user_id, public.user_tz(m.user_id) as tz,
           greatest(m.created_at, (select created_at from g)) as since
    from social_group_members m join profiles pr on pr.id = m.user_id
    where m.group_id = p_group_id and (pr.id = uid or pr.friends_can_view_summary)
  ),
  mem2 as (
    select mem.*, (mem.since at time zone mem.tz)::date as d0, (now() at time zone mem.tz)::date as d1 from mem
  ),
  daily as (
    select mem2.user_id, e.local_day as day, sum(e.amount_oz) as oz
    from mem2 join water_entries e on e.user_id = mem2.user_id and e.created_at >= mem2.since - interval '1 day' and e.local_day >= mem2.d0
    group by 1, 2
  ),
  goals as (
    select d.user_id, d.day, d.oz,
           public.goal_on(d.user_id, d.day, coalesce(ts.daily_goal_oz, 128))
             + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = d.user_id and a.local_day = d.day), 0) as goal
    from daily d left join tracker_settings ts on ts.id = d.user_id
  ),
  byday as (select day, sum(oz) as oz from daily group by day)
  select jsonb_build_object(
    'since', (select (created_at at time zone 'UTC')::date from g),
    'total_oz', coalesce((select round(sum(oz), 1) from daily), 0),
    'goal_days', coalesce((select count(*) from goals where oz >= goal), 0),
    'member_days', coalesce((select sum(d1 - d0 + 1) from mem2), 0),
    'active_days', coalesce((select count(*) from byday), 0),
    'best_day', (select jsonb_build_object('day', day, 'oz', round(oz, 1)) from byday order by oz desc, day desc limit 1)
  ) into res;
  return res;
end;
$function$;

revoke all on function public.get_group_alltime(uuid) from public, anon;
grant execute on function public.get_group_alltime(uuid) to authenticated;
