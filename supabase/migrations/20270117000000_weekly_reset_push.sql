-- Sunday-evening push before weekly group leaderboards reset (Monday 00:00 local).
-- Sent once per week between 6 PM and 9 PM local to users with reminders on, a device registered,
-- and at least one group with 2+ members. Respects quiet hours. Uses get_group() so ranks match the app.
create or replace function public.claim_weekly_reset_notifications()
returns table(user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  r record; g record; d jsonb; ranked jsonb; me int; n int; gap numeric;
  best_rank int; best_name text; best_id uuid; best_gap numeric; best_n int;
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
      select ord::int into me from jsonb_array_elements(ranked) with ordinality as t(e, ord) where (e->>'is_me')::boolean;
      continue when me is null;
      gap := case when me = 1 then coalesce((ranked->0->>'pct')::numeric, 0) - coalesce((ranked->1->>'pct')::numeric, 0)
                  else coalesce((ranked->(me - 2)->>'pct')::numeric, 0) - coalesce((ranked->(me - 1)->>'pct')::numeric, 0) end;
      -- Prefer the group where you're closest to moving up (or defending first).
      if best_rank is null or me < best_rank or (me = best_rank and gap < best_gap) then
        best_rank := me; best_name := d->'group'->>'name'; best_id := g.group_id; best_gap := gap; best_n := n;
      end if;
    end loop;
    perform set_config('request.jwt.claims', '', true);
    continue when best_rank is null;

    if best_rank = 1 then
      ti := format('You''re #1 in %s', left(best_name, 40));
      bo := case when best_gap <= 10 then format('Only %s pts ahead and the leaderboard resets at midnight. Lock it in with one more bottle.', round(greatest(best_gap, 0)))
                 else 'The weekly leaderboard resets at midnight. Finish strong to keep the crown.' end;
    elsif best_rank <= 3 then
      ti := format('#%s in %s, final night', best_rank, left(best_name, 40));
      bo := format('You''re %s pts behind #%s and the leaderboard resets at midnight. A bottle or two could do it.', round(greatest(best_gap, 1)), best_rank - 1);
    else
      ti := 'Leaderboards reset at midnight';
      bo := format('You''re #%s of %s in %s. Every ounce tonight still counts.', best_rank, best_n, left(best_name, 40));
    end if;

    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'weekly_reset', ti, bo, '/groups/' || best_id, r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/groups/' || best_id; tag := 'tally-weekly-reset';
    return next;
  end loop;
end;
$$;
revoke all on function public.claim_weekly_reset_notifications() from public, anon, authenticated;
grant execute on function public.claim_weekly_reset_notifications() to service_role;
