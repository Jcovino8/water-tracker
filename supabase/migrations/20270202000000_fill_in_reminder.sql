-- Evening "fill in your day" reminder: when today looks under-tracked (less than 35% of goal logged
-- with ~2.5 hours to bedtime), invite the user to describe their day to the coach, who logs it for them.
-- Takes priority over the streak/behind nudges at that hour; once per day.
do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
  anchor text := $a$        elsif streak >= 2 and now_min >= sleep_min - 180 and not 'streak' = any(kinds) then$a$;
begin
  if position('''fill_in''' in def) > 0 then return; end if;
  if position(anchor in def) = 0 then raise exception 'coach_claim_notifications changed; update this migration'; end if;
  execute replace(def, anchor, $r$        elsif now_min >= sleep_min - 150 and r.today_oz < r.goal * 0.35 and not 'fill_in' = any(kinds)
              and exists (select 1 from water_entries we where we.user_id = r.uid and we.created_at < now() - interval '2 days') then
          k := 'fill_in';
          ti := case when r.today_oz = 0 then 'Did you forget to log today?' else format('Only %s oz logged today', round(r.today_oz)) end;
          bo := 'Tell the coach roughly what you drank and it''ll fill in your day for you.';
          u := '/coach?fill=today';
$r$ || anchor);
end $$;
