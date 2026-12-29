-- 0148a: weekly_reset push ranks by week pct with shared ranks ("tied for #N"), skips groups where I logged
-- nothing or nobody else did, and measures the gap by pct. Body copied from live with pg_get_functiondef.
CREATE OR REPLACE FUNCTION public.claim_weekly_reset_notifications()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  r record; g record; d jsonb; ranked jsonb; me int; n int; gap numeric; my_pct numeric; tied boolean; others_active int;
  best_rank int; best_name text; best_id uuid; best_gap numeric; best_n int; best_tied boolean;
  ti text; bo text;
begin
  for r in
    select cs.user_id as uid, cs.quiet_start, cs.quiet_end, n.nl
      from coach_settings cs
      cross join lateral (select (now() at time zone public.user_tz(cs.user_id)) as nl) n
     where cs.enabled
       and extract(isodow from n.nl) = 7 and n.nl::time >= '18:00' and n.nl::time < '21:00'
       and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
       and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind = 'weekly_reset' and cn.local_day = n.nl::date)
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    best_rank := null;
    -- Evaluate leaderboards as this user so privacy and ranking rules are identical to the app.
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    for g in
      select m.group_id from social_group_members m
       where m.user_id = r.uid and (select count(*) from social_group_members x where x.group_id = m.group_id) >= 2
    loop
      d := public.get_group(g.group_id, 'week');
      continue when d is null or d->'members' is null;
      select coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into ranked
        from jsonb_array_elements(d->'members') with ordinality as t(e, ord) where (e->>'visible')::boolean;
      n := jsonb_array_length(ranked);
      continue when n < 2;
      -- Competition rank by week pct, not array position (0148a): ties share a rank, and a week with nothing logged has no rank.
      select coalesce((e->>'pct')::numeric, 0) into my_pct from jsonb_array_elements(ranked) e where (e->>'is_me')::boolean limit 1;
      continue when my_pct is null or my_pct <= 0;
      select 1 + count(*) filter (where coalesce((e->>'pct')::numeric, 0) > my_pct),
             count(*) filter (where coalesce((e->>'pct')::numeric, 0) = my_pct and not coalesce((e->>'is_me')::boolean, false)) > 0,
             count(*) filter (where coalesce((e->>'pct')::numeric, 0) > 0 and not coalesce((e->>'is_me')::boolean, false))
        into me, tied, others_active
        from jsonb_array_elements(ranked) e;
      -- Being the only one who logged anything isn't a win worth a "#1" push.
      continue when others_active = 0;
      gap := case when me = 1 then my_pct - coalesce((select max(coalesce((e->>'pct')::numeric, 0)) from jsonb_array_elements(ranked) e
                                                        where coalesce((e->>'pct')::numeric, 0) < my_pct), 0)
                  else coalesce((select min(coalesce((e->>'pct')::numeric, 0)) from jsonb_array_elements(ranked) e
                                  where coalesce((e->>'pct')::numeric, 0) > my_pct), my_pct) - my_pct end;
      if tied then gap := 0; end if;
      -- Prefer the group where you're closest to moving up (or defending first).
      if best_rank is null or me < best_rank or (me = best_rank and gap < best_gap) then
        best_rank := me; best_name := d->'group'->>'name'; best_id := g.group_id; best_gap := gap; best_n := n; best_tied := tied;
      end if;
    end loop;
    perform set_config('request.jwt.claims', '', true);
    continue when best_rank is null;

    if best_rank = 1 then
      ti := format(case when best_tied then 'You''re tied for #1 in %s' else 'You''re #1 in %s' end, left(best_name, 40));
      bo := 'Leaderboards reset at midnight. Nice week.';
    elsif best_rank <= 3 then
      ti := format(case when best_tied then 'Tied for #%s in %s' else '#%s in %s' end, best_rank, left(best_name, 40));
      bo := format(case when best_tied then 'You''re tied for #%s in %s. The leaderboard resets at midnight.' else 'You''re #%s in %s. The leaderboard resets at midnight.' end, best_rank, left(best_name, 40));
    else
      ti := 'Leaderboards reset at midnight';
      bo := 'Leaderboards reset at midnight. A fresh week starts tomorrow.';
    end if;

    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'weekly_reset', ti, bo, '/groups/' || best_id, r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/groups/' || best_id; tag := 'tally-weekly-reset';
    return next;
    exception when others then
      raise warning 'claim_weekly_reset_notifications skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;
