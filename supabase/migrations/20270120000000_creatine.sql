-- Optional creatine tracking: a profile flag (asked once), attach creatine to any log like
-- electrolytes, and one gentle evening reminder for people who opted in.
alter table public.tracker_settings add column if not exists takes_creatine boolean;  -- null = not asked yet
alter table public.tracker_settings add column if not exists creatine_grams numeric not null default 5 check (creatine_grams between 1 and 25);

alter table public.water_entry_additions drop constraint if exists water_entry_additions_addition_type_check;
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.water_entry_additions'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%addition_type%' loop
    execute format('alter table public.water_entry_additions drop constraint %I', c);
  end loop;
end $$;
alter table public.water_entry_additions add constraint water_entry_additions_type_check check (addition_type in ('electrolyte_mix', 'creatine'));

create or replace function public.set_entry_creatine(p_entry_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g numeric;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from water_entries where id = p_entry_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'That log was not found.');
  end if;
  if p_on then
    -- Once per day is plenty: move today's creatine to this log instead of stacking doses.
    delete from water_entry_additions a using water_entries e
     where a.water_entry_id = e.id and a.user_id = uid and a.addition_type = 'creatine' and e.id <> p_entry_id
       and (e.created_at at time zone public.user_tz(uid))::date = (select (created_at at time zone public.user_tz(uid))::date from water_entries where id = p_entry_id);
    select coalesce(creatine_grams, 5) into g from tracker_settings where id = uid;
    insert into water_entry_additions (water_entry_id, user_id, addition_name, addition_type, serving_count)
    values (p_entry_id, uid, 'Creatine', 'creatine', 1)
    on conflict (water_entry_id, addition_type) do nothing;
    update tracker_settings set takes_creatine = true where id = uid and takes_creatine is distinct from true;
  else
    delete from water_entry_additions where water_entry_id = p_entry_id and user_id = uid and addition_type = 'creatine';
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end;
$$;
revoke all on function public.set_entry_creatine(uuid, boolean) from public, anon;
grant execute on function public.set_entry_creatine(uuid, boolean) to authenticated;

-- Today's status + streak of consecutive days with creatine logged.
create or replace function public.get_creatine_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); tz text; today date; d date; streak int := 0; days date[];
begin
  if uid is null then return null; end if;
  tz := public.user_tz(uid); today := (now() at time zone tz)::date;
  select array_agg(distinct (e.created_at at time zone tz)::date) into days
    from water_entry_additions a join water_entries e on e.id = a.water_entry_id
   where a.user_id = uid and a.addition_type = 'creatine' and e.created_at > now() - interval '120 days';
  days := coalesce(days, '{}');
  d := case when today = any(days) then today else today - 1 end;
  while d = any(days) loop streak := streak + 1; d := d - 1; end loop;
  return jsonb_build_object('today', today = any(days), 'streak', streak,
    'grams', (select coalesce(creatine_grams, 5) from tracker_settings where id = uid));
end;
$$;
revoke all on function public.get_creatine_status() from public, anon;
grant execute on function public.get_creatine_status() to authenticated;

-- Evening reminder (7-9 PM local) if you take creatine and haven't logged it. Once a day; respects
-- the reminders toggle and quiet hours; doesn't use the coach's daily budget.
create or replace function public.claim_creatine_reminders()
returns table(user_id uuid, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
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
    continue when coach_in_window(r.nl::time, r.quiet_start, r.quiet_end);
    perform set_config('request.jwt.claims', json_build_object('sub', r.uid, 'role', 'authenticated')::text, true);
    streak := coalesce((public.get_creatine_status()->>'streak')::int, 0);
    perform set_config('request.jwt.claims', '', true);
    bo := case when streak >= 3 then format('Keep your %s-day creatine streak going. Add it to your next bottle.', streak)
               else 'Haven''t logged creatine today. Mix it into your next bottle and tap it in.' end;
    insert into coach_notifications (user_id, kind, title, body, url, local_day) values (r.uid, 'creatine', 'Creatine check', bo, '/', r.nl::date);
    user_id := r.uid; title := 'Creatine check'; body := bo; url := '/'; tag := 'tally-creatine';
    return next;
  end loop;
end;
$$;
revoke all on function public.claim_creatine_reminders() from public, anon, authenticated;
grant execute on function public.claim_creatine_reminders() to service_role;

do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
begin
  if position('''creatine''' in def) = 0 then
    execute replace(def, $r$'weekly_reset')$r$, $r$'weekly_reset', 'creatine')$r$);
  end if;
end $$;
