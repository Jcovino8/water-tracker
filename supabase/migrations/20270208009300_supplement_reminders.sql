-- No once-a-day limit: any supplement can go on any log, as often as you like.
create or replace function public.set_entry_supplement(p_entry_id uuid, p_key text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lbl text := public.supplement_label(p_key);
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if lbl is null then return jsonb_build_object('ok', false, 'error', 'Unknown supplement.'); end if;
  if not exists (select 1 from water_entries where id = p_entry_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'That log was not found.');
  end if;
  if p_on then
    insert into water_entry_additions (water_entry_id, user_id, addition_name, addition_type, serving_count)
    values (p_entry_id, uid, lbl, p_key, 1) on conflict (water_entry_id, addition_type) do nothing;
  else
    delete from water_entry_additions where water_entry_id = p_entry_id and user_id = uid and addition_type = p_key;
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end $$;

-- When each supplement usually gets logged (median local time, last 30 days) and how many of the last 14 days had it.
create or replace function public.get_supplement_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  with z as (select public.user_tz(auth.uid()) tz),
  l as (
    select a.addition_type k, (e.created_at at time zone z.tz) lt
    from water_entry_additions a join water_entries e on e.id = a.water_entry_id, z
    where a.user_id = auth.uid() and a.addition_type <> 'electrolyte_mix' and e.created_at > now() - interval '30 days'
  ), firsts as (select k, lt::date d, min(lt) lt from l group by 1, 2)
  select coalesce(jsonb_object_agg(k, jsonb_build_object(
    'usual_minute', case when n >= 3 then usual end,
    'days_14', d14, 'today', today)), '{}'::jsonb)
  from (
    select f.k, count(*) n,
      round(percentile_cont(0.5) within group (order by extract(hour from f.lt) * 60 + extract(minute from f.lt)))::int usual,
      count(*) filter (where f.d > (now() at time zone (select tz from z))::date - 14) d14,
      bool_or(f.d = (now() at time zone (select tz from z))::date) today
    from firsts f group by f.k
  ) s;
$$;
revoke all on function public.get_supplement_stats() from public, anon;
grant execute on function public.get_supplement_stats() to authenticated;

-- Supplement reminders replace the creatine-only one (same cron hook). One push a day at most, about 45 minutes
-- after the time you usually log the first supplement you haven't logged yet. Needs 3+ logs of it in 30 days,
-- coach reminders on, a device, and not in quiet hours. Neutral wording, no streaks (0164).
create or replace function public.claim_creatine_reminders()
returns table(user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare r record; bo text; ti text;
begin
  for r in
    with base as (
      select cs.user_id uid, cs.quiet_start, cs.quiet_end, z.tz, (now() at time zone z.tz) nl, ts.supplements
      from coach_settings cs
      join tracker_settings ts on ts.id = cs.user_id and cardinality(ts.supplements) > 0
      cross join lateral (select public.user_tz(cs.user_id) tz) z
      where cs.enabled
        and exists (select 1 from push_subscriptions ps where ps.user_id = cs.user_id)
        and not exists (select 1 from coach_notifications cn where cn.user_id = cs.user_id and cn.kind in ('supplement', 'creatine')
                        and cn.local_day = (now() at time zone z.tz)::date)
    ), hist as (
      select b.uid, k, b.nl, b.quiet_start, b.quiet_end,
        (select percentile_cont(0.5) within group (order by m) from (
           select min(extract(hour from (e.created_at at time zone b.tz)) * 60 + extract(minute from (e.created_at at time zone b.tz))) m
           from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and e.created_at > now() - interval '30 days'
           group by (e.created_at at time zone b.tz)::date having true) x) usual,
        (select count(distinct (e.created_at at time zone b.tz)::date) from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and e.created_at > now() - interval '30 days') n,
        exists (select 1 from water_entry_additions a join water_entries e on e.id = a.water_entry_id
           where a.user_id = b.uid and a.addition_type = k and (e.created_at at time zone b.tz)::date = b.nl::date) done
      from base b, unnest(b.supplements) k
    )
    select distinct on (h.uid) h.uid, h.k, h.nl, h.quiet_start, h.quiet_end, h.usual
    from hist h
    where not h.done and h.n >= 3 and h.usual is not null
      and extract(hour from h.nl) * 60 + extract(minute from h.nl) between h.usual + 45 and h.usual + 180
    order by h.uid, h.usual
  loop
    begin
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    ti := public.supplement_label(r.k) || ' check';
    bo := 'You usually log ' || lower(public.supplement_label(r.k)) || ' around ' || to_char(time '00:00' + make_interval(mins => r.usual::int), 'FMHH12:MI AM') || '. Tap it onto a bottle when you have it.';
    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'supplement', ti, bo, '/', r.nl::date);
    user_id := r.uid; title := ti; body := bo; url := '/'; tag := 'tally-supplement';
    return next;
    exception when others then
      raise warning 'claim_creatine_reminders skipped user %: %', r.uid, sqlerrm;
    end;
  end loop;
end $$;
