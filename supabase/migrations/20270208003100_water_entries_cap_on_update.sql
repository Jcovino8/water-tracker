-- 0090: the 400 oz/day cap only ran on direct inserts. Definer RPCs (update_entry_amount, coach_edit_log,
-- tap logging) run as the owner, so the current_user gate skipped them, and updates were never checked.
-- Gate on "a signed-in user's request" (auth.uid() is set), which also covers definer RPCs. Cron, service
-- and maintenance work has no JWT sub and stays exempt. Insert body copied from live; day now uses local_day.
CREATE OR REPLACE FUNCTION public.guard_water_entry_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_tz text; v_day date; v_start timestamptz; v_total numeric; v_recent int;
begin
  if current_user not in ('authenticated', 'anon') and auth.uid() is null then return new; end if;
  v_tz := public.user_tz(new.user_id);
  v_day := coalesce(new.local_day, public.tally_day_in(new.created_at, v_tz));
  -- Serialise per user so a burst of parallel inserts can't all slip under the cap.
  perform pg_advisory_xact_lock(hashtext('water_cap:' || new.user_id::text));
  select coalesce(sum(amount_oz), 0) into v_total from water_entries
   where user_id = new.user_id and local_day = v_day;
  if v_total + new.amount_oz > 400 then
    raise exception 'That''s more than a day''s worth. Check the amount.' using errcode = 'P0001';
  end if;
  select count(*) into v_recent from water_entries
   where user_id = new.user_id and created_at > now() - interval '1 hour' and created_at <= now() + interval '5 minutes';
  if v_recent >= 60 then
    raise exception 'That''s a lot of logs in an hour. Try again in a bit.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

create or replace function public.guard_water_entry_cap_update()
returns trigger language plpgsql set search_path = public as $$
declare v_total numeric;
begin
  if current_user not in ('authenticated', 'anon') and auth.uid() is null then return new; end if;
  if new.amount_oz <= old.amount_oz and new.local_day = old.local_day then return new; end if;
  perform pg_advisory_xact_lock(hashtext('water_cap:' || new.user_id::text));
  select coalesce(sum(amount_oz), 0) into v_total from water_entries
   where user_id = new.user_id and local_day = new.local_day and id <> new.id;
  if v_total + new.amount_oz > 400 then
    raise exception 'That''s more than a day''s worth. Check the amount.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists water_entries_zz_cap_update on public.water_entries;
create trigger water_entries_zz_cap_update before update of amount_oz, created_at, local_day on public.water_entries
  for each row execute function public.guard_water_entry_cap_update();
