-- Crew leaderboard: use each person's adjusted goal (base + that day's workout/heat/sleep/caffeine
-- adjustments), the same goal the home page and group pages use. It previously used base × days.
do $$
declare def text := pg_get_functiondef('public.get_crew(integer, uuid)'::regprocedure);
  old text := 'coalesce(ts.daily_goal_oz, 128) * v_days as goal';
begin
  if position('daily_adjustments' in def) > 0 then return; end if;
  if position(old in def) = 0 then raise exception 'get_crew changed; update this migration'; end if;
  execute replace(def, old,
    'coalesce(ts.daily_goal_oz, 128) * v_days
             + coalesce((select sum(a.oz) from daily_adjustments a
                          where a.user_id = p.user_id and a.local_day between v_start and public.tally_today()), 0) as goal');
end $$;
