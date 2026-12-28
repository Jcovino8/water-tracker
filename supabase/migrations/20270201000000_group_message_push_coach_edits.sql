-- 1) Push group members when someone posts in a group chat.
-- 2) coach_edit_log: the only write path the AI coach uses to fix today's or yesterday's logs.

-- ---------------------------------------------------------------- group message push
create or replace function public.notify_group_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare who text; gname text; m record; nid uuid;
  secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  if new.kind <> 'text' or new.user_id is null then return new; end if;
  select coalesce(nullif(display_name, ''), username, 'Someone') into who from profiles where id = new.user_id;
  select name into gname from social_groups where id = new.group_id;
  for m in
    select sm.user_id from social_group_members sm
     where sm.group_id = new.group_id and sm.user_id <> new.user_id
       and exists (select 1 from push_subscriptions ps where ps.user_id = sm.user_id)
       -- At most one chat push per person per group every 2 minutes, so a burst of texts doesn't spam.
       and not exists (select 1 from coach_notifications cn where cn.user_id = sm.user_id and cn.kind = 'group_message'
                         and cn.url = '/groups/' || new.group_id and cn.sent_at > now() - interval '2 minutes')
  loop
    insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
    values (m.user_id, 'group_message', left(coalesce(gname, 'Your group'), 60),
            left(coalesce(who, 'Someone'), 40) || ': ' || left(new.body, 140),
            '/groups/' || new.group_id, (now() at time zone public.user_tz(m.user_id))::date, new.user_id)
    returning id into nid;
    perform net.http_post(
      url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', secret),
      body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  end loop;
  return new;
exception when others then
  raise warning 'group message notification failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.notify_group_message() from public, anon, authenticated;
drop trigger if exists notify_group_message on public.group_messages;
create trigger notify_group_message after insert on public.group_messages for each row execute function public.notify_group_message();

-- Chat pushes don't count against the coach's daily reminder budget or spacing.
do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
begin
  if position('''group_message''' in def) = 0 then
    execute replace(def, $r$'group_join')$r$, $r$'group_join', 'group_message')$r$);
  end if;
end $$;

-- ---------------------------------------------------------------- coach edits
-- p_action: 'add' | 'update' | 'delete'. p_day: 'today' | 'yesterday' (local to the user).
-- p_time: 'HH:MM' local (add only; defaults to noon yesterday / now today).
create or replace function public.coach_edit_log(
  p_action text, p_day text default 'today', p_oz numeric default null, p_time text default null,
  p_entry_id uuid default null, p_drink_type text default 'water')
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); tz text; today date; d date; e water_entries; ts timestamptz; v numeric := round(p_oz, 1);
  dt text := coalesce(nullif(p_drink_type, ''), 'water');
begin
  if uid is null then raise exception 'Sign in again.' using errcode = '28000'; end if;
  tz := public.user_tz(uid);
  today := (now() at time zone tz)::date;

  if p_action = 'add' then
    d := case p_day when 'today' then today when 'yesterday' then today - 1 else null end;
    if d is null then return jsonb_build_object('ok', false, 'error', 'Only today and yesterday can be edited.'); end if;
    if v is null or v <= 0 or v > 128 then return jsonb_build_object('ok', false, 'error', 'Amount must be between 0.1 and 128 oz.'); end if;
    if dt not in ('water', 'sparkling', 'electrolyte', 'tea', 'coffee', 'juice', 'milk', 'soda', 'sports', 'energy')
      then dt := 'water'; end if;
    if p_time ~ '^\d{1,2}:\d{2}$' then ts := (d + p_time::time) at time zone tz;
    elsif d = today then ts := now();
    else ts := (d + time '12:00') at time zone tz; end if;
    if ts > now() then ts := now(); end if;
    if (ts at time zone tz)::date <> d then return jsonb_build_object('ok', false, 'error', 'That time is outside the day.'); end if;
    insert into water_entries (user_id, amount_oz, volume_oz, source, bottle_name, drink_type, created_at)
    values (uid, v, case when dt = 'water' then null else v end, 'manual', 'Coach', dt, ts) returning * into e;
    return jsonb_build_object('ok', true, 'action', 'add', 'day', d, 'amount_oz', e.amount_oz, 'at', to_char(ts at time zone tz, 'FMHH12:MI AM'));
  end if;

  select * into e from water_entries where id = p_entry_id and user_id = uid;
  if not found then return jsonb_build_object('ok', false, 'error', 'That log was not found.'); end if;
  if (e.created_at at time zone tz)::date < today - 1 then return jsonb_build_object('ok', false, 'error', 'Only today and yesterday can be edited.'); end if;

  if p_action = 'delete' then
    delete from water_entries where id = e.id;
    return jsonb_build_object('ok', true, 'action', 'delete', 'amount_oz', e.amount_oz);
  elsif p_action = 'update' then
    if e.source <> 'manual' then return jsonb_build_object('ok', false, 'error', 'Bottle taps can''t be resized. Delete it and add the right amount instead.'); end if;
    if v is null or v <= 0 or v > 128 then return jsonb_build_object('ok', false, 'error', 'Amount must be between 0.1 and 128 oz.'); end if;
    update water_entries
       set amount_oz = case when coalesce(drink_type, 'water') = 'water' then v else round(v * drink_factor(drink_type), 1) end,
           volume_oz = case when coalesce(drink_type, 'water') = 'water' then volume_oz else v end
     where id = e.id returning * into e;
    return jsonb_build_object('ok', true, 'action', 'update', 'amount_oz', e.amount_oz);
  end if;
  return jsonb_build_object('ok', false, 'error', 'Unknown action.');
end;
$$;
revoke all on function public.coach_edit_log(text, text, numeric, text, uuid, text) from public, anon;
grant execute on function public.coach_edit_log(text, text, numeric, text, uuid, text) to authenticated;
