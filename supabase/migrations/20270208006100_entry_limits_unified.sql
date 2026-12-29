-- 0054: one set of limits for water entries everywhere: 0.1 to 128 oz, 72-hour window.
-- 1. A second check caps amount_oz at 128 (the 256 check stays). 0 live rows exceed 128 (max 100), and no
--    app path writes more: Log screen and /quick clamp to 128, bottle sizes are 4-128, and edits are <= 128.
--    Added NOT VALID, then validated.
-- 2. coach_edit_log uses the same 72 h window as inserts and update_entry_amount, not "today and yesterday".
--    p_day also accepts a YYYY-MM-DD date within the last 3 days. 'today' and 'yesterday' work as before.
alter table public.water_entries add constraint water_entries_amount_oz_max128 check (amount_oz <= 128) not valid;
alter table public.water_entries validate constraint water_entries_amount_oz_max128;

create or replace function public.coach_edit_log(p_action text, p_day text DEFAULT 'today'::text, p_oz numeric DEFAULT NULL::numeric, p_time text DEFAULT NULL::text, p_entry_id uuid DEFAULT NULL::uuid, p_drink_type text DEFAULT 'water'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); tz text; today date; d date; e water_entries; ts timestamptz; v numeric := round(p_oz, 1);
  dt text := coalesce(nullif(p_drink_type, ''), 'water');
begin
  if uid is null then raise exception 'Sign in again.' using errcode = '28000'; end if;
  tz := public.user_tz(uid);
  today := (now() at time zone tz)::date;

  if p_action = 'add' then
    -- 'today', 'yesterday' or a YYYY-MM-DD date within the same 3-day window the Log screen allows (0054).
    d := case when p_day = 'today' then today when p_day = 'yesterday' then today - 1
              when p_day ~ '^\d{4}-\d{2}-\d{2}$' then p_day::date else null end;
    if d is null or d > today or d < today - 3 then return jsonb_build_object('ok', false, 'error', 'Only the last 3 days can be edited.'); end if;
    if v is null or v <= 0 or v > 128 then return jsonb_build_object('ok', false, 'error', 'Amount must be between 0.1 and 128 oz.'); end if;
    if dt not in ('water', 'sparkling', 'electrolyte', 'tea', 'coffee', 'juice', 'milk', 'soda', 'sports', 'energy')
      then dt := 'water'; end if;
    if p_time ~ '^\d{1,2}:\d{2}$' then ts := (d + p_time::time) at time zone tz;
    elsif d = today then ts := now();
    else ts := (d + time '12:00') at time zone tz; end if;
    if ts > now() + interval '10 minutes' then return jsonb_build_object('ok', false, 'error', 'That time hasn''t happened yet, so I only logged drinks you already had.'); end if;
    if ts > now() then ts := now(); end if;
    if (ts at time zone tz)::date <> d then return jsonb_build_object('ok', false, 'error', 'That time is outside the day.'); end if;
    if ts < now() - interval '72 hours' then return jsonb_build_object('ok', false, 'error', 'Only the last 3 days can be edited.'); end if;
    insert into water_entries (user_id, amount_oz, volume_oz, source, bottle_name, drink_type, created_at)
    values (uid, v, case when dt = 'water' then null else v end, 'manual', 'Coach', dt, ts) returning * into e;
    return jsonb_build_object('ok', true, 'action', 'add', 'day', d, 'amount_oz', e.amount_oz, 'at', to_char(ts at time zone tz, 'FMHH12:MI AM'));
  end if;

  select * into e from water_entries where id = p_entry_id and user_id = uid;
  if not found then return jsonb_build_object('ok', false, 'error', 'That log was not found.'); end if;
  if e.created_at < now() - interval '72 hours' then return jsonb_build_object('ok', false, 'error', 'Logs older than 3 days can''t be edited.'); end if;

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
$function$
;
