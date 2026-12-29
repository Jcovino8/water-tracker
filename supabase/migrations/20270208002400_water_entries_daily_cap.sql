-- 0043: no impossible days. A user's local day can't go past 400 oz, and at most 60 logs per rolling hour.
-- Named zz_ so it fires after the drink-factor trigger and checks the amount that actually counts.
-- Invoker on purpose (current_user must be the caller). Applies to app and API inserts (authenticated, service_role), not to internal maintenance run as the owner (demo fixtures).
create or replace function public.guard_water_entry_cap()
returns trigger language plpgsql set search_path = public as $$
declare
  v_tz text; v_day date; v_start timestamptz; v_total numeric; v_recent int;
begin
  if current_user not in ('authenticated', 'anon', 'service_role') then return new; end if;
  v_tz := public.user_tz(new.user_id);
  v_day := public.tally_day_in(new.created_at, v_tz);
  v_start := v_day::timestamp at time zone v_tz;
  -- Serialise per user so a burst of parallel inserts can't all slip under the cap.
  perform pg_advisory_xact_lock(hashtext('water_cap:' || new.user_id::text));
  select coalesce(sum(amount_oz), 0) into v_total from water_entries
   where user_id = new.user_id and created_at >= v_start and created_at < ((v_day + 1)::timestamp at time zone v_tz);
  if v_total + new.amount_oz > 400 then
    raise exception 'That''s more than a day''s worth. Check the amount.' using errcode = 'P0001';
  end if;
  select count(*) into v_recent from water_entries
   where user_id = new.user_id and created_at > now() - interval '1 hour' and created_at <= now() + interval '5 minutes';
  if v_recent >= 60 then
    raise exception 'That''s a lot of logs in an hour. Try again in a bit.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists water_entries_zz_cap on public.water_entries;
create trigger water_entries_zz_cap before insert on public.water_entries
  for each row execute function public.guard_water_entry_cap();
