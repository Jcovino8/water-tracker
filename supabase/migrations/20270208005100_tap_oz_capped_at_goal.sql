-- 0105 (App Store 1.4.1): level points from tapped ounces no longer grow past the day's goal.
-- Tap oz per local day counts up to that day's goal (goal_on + that day's adjustments, the same goal
-- get_hydration_overview uses). Days under goal count in full. Same signature, so additive.
-- Previous body (from live): select coalesce(round(sum(amount_oz), 1), 0) from water_entries where user_id = (select auth.uid()) and source = 'nfc';
create or replace function public.get_my_tap_oz()
 returns numeric
 language sql
 stable
 set search_path to 'public'
as $function$
  with u as (select (select auth.uid()) as uid),
  g as (select coalesce((select daily_goal_oz from tracker_settings, u where id = u.uid), 128) as v),
  t as (
    select local_day as day, sum(amount_oz) as oz
    from water_entries, u where user_id = u.uid and source = 'nfc' group by 1
  ),
  adj as (select local_day as day, sum(oz) as oz from daily_adjustments, u where user_id = u.uid group by 1)
  select coalesce(round(sum(least(t.oz, greatest(public.goal_on(u.uid, t.day, g.v) + coalesce(adj.oz, 0), 0))), 1), 0)
  from t cross join u cross join g left join adj on adj.day = t.day;
$function$;
