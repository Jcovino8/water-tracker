-- 0069: cron batch functions had no per-user error isolation, so one bad row rolled back the whole run for everyone.
-- Each per-user loop body now runs in its own begin/exception block: a failure logs a warning and skips that user.
-- Bodies copied from live pg_get_functiondef; only the begin/exception wrappers are new.
-- (An error raised by the driving query itself still aborts the run; those queries only read settings.)

CREATE OR REPLACE FUNCTION public.coach_claim_notifications(p_force_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  t time;
  now_min int;
  today date;
  r record;
  k text; ti text; bo text; u text;
begin
  for r in
    select cs.user_id as uid, cs.max_per_day, cs.quiet_start, cs.quiet_end,
           coalesce(ts.daily_goal_oz, 128) + coalesce((select sum(da.oz) from daily_adjustments da where da.user_id = cs.user_id and da.local_day = n.nl::date), 0) as goal,
           n.nl as now_local, coalesce(ts.bottle_size_oz, 25) as bottle,
           coalesce(ts.wake_time, '07:00') as wake, coalesce(ts.sleep_time, '23:00') as sleep,
           coalesce(pr.display_name, 'there') as name,
           hp.profile as hp,
           coalesce((select sum(amount_oz) from water_entries we where we.user_id = cs.user_id
                     and we.created_at >= ((n.nl::date)::timestamp at time zone z.tz)), 0) as today_oz,
           (select max(created_at) from water_entries we where we.user_id = cs.user_id) as last_drink,
           (select count(*) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message')) as sent_today,
           (select max(sent_at) from coach_notifications cn where cn.user_id = cs.user_id and cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset', 'creatine', 'group_invite', 'group_join', 'group_message')) as last_sent,
           (select array_agg(kind) from coach_notifications cn where cn.user_id = cs.user_id and cn.local_day = n.nl::date) as kinds
    from coach_settings cs
    cross join lateral (select public.user_tz(cs.user_id) as tz) z
    cross join lateral (select (now() at time zone z.tz) as nl) n
    left join tracker_settings ts on ts.id = cs.user_id
    left join profiles pr on pr.id = cs.user_id
    left join habit_profiles hp on hp.user_id = cs.user_id
    where (p_force_user is null and cs.enabled or cs.user_id = p_force_user)
      and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
  loop
    begin
    k := null;
    t := r.now_local::time;
    now_min := extract(hour from r.now_local) * 60 + extract(minute from r.now_local);
    today := r.now_local::date;
    if p_force_user is not null then
      k := 'test'; ti := 'Coach reminders are on';
      bo := 'This is what a nudge looks like. You''ll only hear from me when it actually helps.'; u := '/';
    else
      -- Global guards: quiet hours, awake window, daily cap, 90-minute spacing.
      continue when coach_in_window(t, r.quiet_start, r.quiet_end);
      continue when not coach_in_window(t, r.wake, (r.sleep - interval '30 minutes')::time);
      continue when r.sent_today >= r.max_per_day;
      continue when r.last_sent is not null and r.last_sent > now() - interval '90 minutes';
      -- After midnight but before wake (a late bedtime), today's totals, kinds and cap have already rolled over
      -- to the new calendar day, so any nudge would be wrong ("Did you forget to log today?"). Stay quiet.
      continue when (extract(hour from t) * 60 + extract(minute from t))::int
                    < (extract(hour from r.wake) * 60 + extract(minute from r.wake))::int;

      declare
        expected numeric := r.goal * coach_expected_fraction(now_min, r.wake, r.sleep);
        deficit numeric := expected - r.today_oz;
        since_drink interval := now() - coalesce(r.last_drink, now() - interval '1 day');
        streak int := coalesce((public.get_hydration_overview_for(r.uid)->>'current_streak')::int, 0);
        slump int := (r.hp->>'slump_start_hour')::int;
        kinds text[] := coalesce(r.kinds, '{}');
        wake_min int := extract(hour from r.wake) * 60 + extract(minute from r.wake);
        sleep_min int := extract(hour from r.sleep) * 60 + extract(minute from r.sleep);
        day_min int := now_min; -- minutes since wake-day midnight; runs past 1440 after midnight
      begin
        -- Bedtimes after midnight (e.g. 00:30): put bed and "now" on the same wake-day clock, as coach_expected_fraction does.
        if sleep_min <= wake_min then sleep_min := sleep_min + 1440; end if;
        if now_min < wake_min then day_min := now_min + 1440; end if;
        if r.today_oz >= r.goal then
          if not 'goal_hit' = any(kinds) and r.last_drink > now() - interval '45 minutes' then
            k := 'goal_hit'; ti := 'Goal crushed';
            bo := format('%s oz today. %s', round(r.today_oz),
                  case when streak >= 2 then format('That''s %s days in a row.', streak) else 'Nice work.' end);
            u := '/';
          end if;
        elsif r.today_oz = 0 and now_min >= wake_min + 75 and not 'kickoff' = any(kinds) then
          k := 'kickoff'; ti := 'Start strong';
          bo := 'Nothing logged yet today. A glass now sets the tone for the whole day.'; u := '/';
        elsif slump is not null and extract(hour from t)::int = slump and deficit > 0 and not 'slump' = any(kinds) then
          k := 'slump'; ti := 'Your dry spell is starting';
          bo := format('You usually go quiet from %s. Finish your bottle before it hits.', to_char(make_time(slump, 0, 0), 'FMHH12 AM'));
          u := '/';
        elsif day_min >= sleep_min - 150 and r.today_oz < r.goal * 0.35 and not 'fill_in' = any(kinds)
              and exists (select 1 from water_entries we where we.user_id = r.uid and we.created_at < now() - interval '2 days') then
          k := 'fill_in';
          ti := case when r.today_oz = 0 then 'Did you forget to log today?' else format('Only %s oz logged today', round(r.today_oz)) end;
          bo := 'Tell the coach roughly what you drank and it''ll fill in your day for you.';
          u := '/coach?fill=today';
        elsif streak >= 2 and day_min >= sleep_min - 180 and not 'streak' = any(kinds) then
          -- Near bedtime, only suggest volume when one small bottle closes the gap (0078).
          if r.goal - r.today_oz <= least(r.bottle, 24) then
            k := 'streak'; ti := format('Keep your %s-day streak', streak);
            bo := format('%s oz to go before bed. One more bottle gets you there.', round(r.goal - r.today_oz));
          else
            k := 'streak'; ti := format('Your %s-day streak', streak);
            bo := 'Log what you''ve had today. If you''re short, tomorrow''s a fresh start.';
          end if;
          u := '/';
        elsif deficit >= r.bottle and since_drink > interval '90 minutes' and coalesce(array_length(array_positions(kinds, 'behind'), 1), 0) < 2 then
          k := 'behind'; ti := format('%s oz behind pace', round(deficit));
          bo := format('It''s been %s since your last drink. Time for a refill.',
                case when since_drink > interval '20 hours' then 'a while'
                     when since_drink >= interval '2 hours' then extract(hour from since_drink)::int || ' hours'
                     else '90 minutes' end);
          u := '/';
        end if;
      end;
    end if;

    if k is not null then
      insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, k, ti, bo, u, today);
      user_id := r.uid; title := ti; body := bo; url := u; tag := 'tally-' || k;
      return next;
    end if;
    exception when others then
      raise warning 'coach_claim_notifications skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_creatine_reminders()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r record; streak int; bo text;
begin
  for r in
    select cs.user_id as uid, cs.quiet_start, cs.quiet_end, n.nl, z.tz
      from coach_settings cs
      join tracker_settings ts on ts.id = cs.user_id and ts.takes_creatine
      cross join lateral (select public.user_tz(cs.user_id) as tz) z
      cross join lateral (select (now() at time zone z.tz) as nl) n
     where cs.enabled and n.nl::time >= '19:00' and n.nl::time < '21:00'
       and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
       and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind = 'creatine' and cn.local_day = n.nl::date)
       and not exists (select 1 from water_entry_additions a join water_entries e on e.id = a.water_entry_id
                        where a.user_id = cs.user_id and a.addition_type = 'creatine' and (e.created_at at time zone z.tz)::date = n.nl::date)
       -- Only nudge people who actually use the feature (logged creatine in the last 2 weeks).
       and exists (select 1 from water_entry_additions a where a.user_id = cs.user_id and a.addition_type = 'creatine' and a.created_at > now() - interval '14 days')
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    streak := coalesce((public.get_creatine_status()->>'streak')::int, 0);
    perform set_config('request.jwt.claims', '', true);
    bo := case when streak >= 3 then format('Keep your %s-day creatine streak going. Add it to your next bottle.', streak)
               else 'Haven''t logged creatine today. Mix it into your next bottle and tap it in.' end;
    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'creatine', 'Creatine check', bo, '/', r.nl::date);
    user_id := r.uid; title := 'Creatine check'; body := bo; url := '/'; tag := 'tally-creatine';
    return next;
    exception when others then
      raise warning 'claim_creatine_reminders skipped user %: %', r.uid, sqlerrm;  -- one bad row must not stop everyone (0069)
    end;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_weekly_reset_notifications()
 RETURNS TABLE(user_id uuid, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      bo := 'Leaderboards reset at midnight. Nice week.';
    elsif best_rank <= 3 then
      ti := format('#%s in %s', best_rank, left(best_name, 40));
      bo := format('You''re #%s in %s. The leaderboard resets at midnight.', best_rank, left(best_name, 40));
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

CREATE OR REPLACE FUNCTION public.refresh_all_habit_profiles()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid; n int := 0;
begin
  for u in select distinct user_id from water_entries where created_at > now() - interval '29 days' loop
    begin
      perform public.refresh_habit_profile(u);
      n := n + 1;
    exception when others then
      raise warning 'refresh_habit_profile % failed: %', u, sqlerrm;  -- 0069
    end;
  end loop;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.demo_restore(p_force boolean DEFAULT false, p_grace interval DEFAULT '02:00:00'::interval)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  f record; s jsonb; uid uuid; shift interval; restored uuid[] := '{}'; out jsonb := '[]';
  cols text;
begin
  -- Present again (or never gone): clear the marker.
  update demo_fixtures d set missing_since = null where missing_since is not null and exists (select 1 from auth.users u where u.id = d.user_id);

  for f in select * from demo_fixtures d where not exists (select 1 from auth.users u where u.id = d.user_id) loop
    if f.missing_since is null and not p_force then
      update demo_fixtures set missing_since = now() where email = f.email;
      continue;
    end if;
    if not p_force and f.missing_since > now() - p_grace then continue; end if;
    -- Someone else holds the email now: leave it alone.
    if exists (select 1 from auth.users where lower(email) = f.email) then continue; end if;

    begin  -- each account restores or rolls back on its own (0069)
    s := f.snapshot; uid := f.user_id;
    shift := (date_trunc('day', now()) - date_trunc('day', f.taken_at));

    cols := public._insertable_cols('auth.users');
    execute format('insert into auth.users (%1$s) select %1$s from jsonb_populate_record(null::auth.users, $1)', cols) using s->'user';
    cols := public._insertable_cols('auth.identities');
    execute format('insert into auth.identities (%1$s) select %1$s from jsonb_populate_recordset(null::auth.identities, $1)', cols) using s->'identities';
    -- handle_new_user created a default profile + settings + bottle; overwrite with the snapshot.

    update profiles p set username = r.username, display_name = r.display_name, bio = r.bio,
           avatar_url = case when r.avatar_url is not null and exists (
                          select 1 from storage.objects o where o.bucket_id = 'avatars'
                             and r.avatar_url like '%/avatars/' || o.name) then r.avatar_url end,
           friends_can_view_summary = r.friends_can_view_summary, gender = r.gender,
           height_inches = r.height_inches, weight_lbs = r.weight_lbs, timezone = r.timezone,
           tour_completed_at = r.tour_completed_at, created_at = r.created_at, updated_at = now()
      from jsonb_populate_record(null::profiles, s->'profile') r where p.id = uid;

    if s->'settings' is not null and s->'settings' <> 'null'::jsonb then
      cols := public._insertable_cols('public.tracker_settings');
      delete from tracker_settings where id = uid;
      execute format('insert into tracker_settings (%1$s) select %1$s from jsonb_populate_record(null::tracker_settings, $1)', cols) using s->'settings';
    end if;

    delete from bottles where user_id = uid;
    cols := public._insertable_cols('public.bottles');
    execute format('insert into bottles (%1$s) select %1$s from jsonb_populate_recordset(null::bottles, $1)', cols) using s->'bottles';

    alter table water_entries disable trigger user;
    alter table water_entries enable trigger water_entries_aa_local_day;  -- snapshots predate local_day (0088)
    cols := public._insertable_cols('public.water_entries');
    execute format('insert into water_entries (%1$s) select %1$s from jsonb_populate_recordset(null::water_entries,
                      (select coalesce(jsonb_agg(x || jsonb_build_object(''created_at'', (x->>''created_at'')::timestamptz + $2)), ''[]'')
                         from jsonb_array_elements($1) x)) r
                    where r.created_at <= now() on conflict do nothing', cols)
      using s->'entries', shift;
    alter table water_entries enable trigger user;

    cols := public._insertable_cols('public.water_entry_additions');
    execute format('insert into water_entry_additions (%1$s) select %1$s from jsonb_populate_recordset(null::water_entry_additions, $1) a
                    where exists (select 1 from water_entries e where e.id = a.water_entry_id) on conflict do nothing', cols) using s->'additions';

    cols := public._insertable_cols('public.coach_messages');
    execute format('insert into coach_messages (%1$s) select %1$s from jsonb_populate_recordset(null::coach_messages, $1) on conflict do nothing', cols) using s->'coach';

    restored := restored || uid;
    update demo_fixtures set missing_since = null, restored_at = now() where email = f.email;
    out := out || to_jsonb(f.email);
    exception when others then
      raise warning 'demo_restore % failed: %', f.email, sqlerrm;
    end;
  end loop;

  if cardinality(restored) = 0 then return jsonb_build_object('restored', out); end if;

  -- Relationships, after every missing account exists again.
  alter table social_group_members disable trigger user;
  alter table group_messages disable trigger user;
  for f in select * from demo_fixtures where user_id = any(restored) loop
    begin
    s := f.snapshot; uid := f.user_id;

    -- Friendships whose other side still exists and isn't blocked.
    insert into friendships (id, requester_id, addressee_id, status, created_at, updated_at)
    select r.id, r.requester_id, r.addressee_id, r.status, r.created_at, r.updated_at
      from jsonb_populate_recordset(null::friendships, s->'friendships') r
     where exists (select 1 from profiles where id = r.requester_id) and exists (select 1 from profiles where id = r.addressee_id)
       and not exists (select 1 from friendships x where (x.requester_id = r.requester_id and x.addressee_id = r.addressee_id)
                                                    or (x.requester_id = r.addressee_id and x.addressee_id = r.requester_id))
       and not exists (select 1 from user_blocks b where (b.blocker_id = r.requester_id and b.blocked_id = r.addressee_id)
                                                    or (b.blocker_id = r.addressee_id and b.blocked_id = r.requester_id))
    on conflict do nothing;

    -- Groups it owned: take ownership back if the group survived (handed off), else recreate it.
    update social_groups g set owner_id = uid from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r where g.id = r.id;
    cols := public._insertable_cols('public.social_groups');
    execute format('insert into social_groups (%1$s) select %1$s from jsonb_populate_recordset(null::social_groups, $1) on conflict do nothing', cols) using s->'owned_groups';
    update social_group_members m set role = 'member'
      from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r
     where m.group_id = r.id and m.user_id <> uid and m.role = 'owner';

    insert into social_group_members (id, group_id, user_id, role, created_at)
    select r.id, r.group_id, r.user_id, r.role, r.created_at
      from jsonb_populate_recordset(null::social_group_members, s->'memberships') r
     where exists (select 1 from social_groups g where g.id = r.group_id) and exists (select 1 from auth.users u where u.id = r.user_id)
    on conflict do nothing;
    update social_group_members m set role = 'owner'
      from jsonb_populate_recordset(null::social_groups, s->'owned_groups') r where m.group_id = r.id and m.user_id = uid;

    cols := public._insertable_cols('public.group_messages');
    execute format('insert into group_messages (%1$s) select %1$s from jsonb_populate_recordset(null::group_messages, $1) r
                    where exists (select 1 from social_groups g where g.id = r.group_id) on conflict do nothing', cols) using s->'group_messages';
    exception when others then
      raise warning 'demo_restore relationships for % failed: %', f.email, sqlerrm;
    end;
  end loop;
  alter table social_group_members enable trigger user;
  alter table group_messages enable trigger user;

  return jsonb_build_object('restored', out);
end;
$function$;
