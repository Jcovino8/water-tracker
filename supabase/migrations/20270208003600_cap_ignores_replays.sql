-- 0039 follow-up: an outbox replay of an entry that was already saved (lost response) was rejected by the cap
-- before ON CONFLICT DO NOTHING could ignore it, so the client said "wasn't saved" for a saved log.
-- Body copied from live.
CREATE OR REPLACE FUNCTION public.guard_water_entry_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_tz text; v_day date; v_total numeric; v_recent int;
begin
  if coalesce(current_setting('fathom.skip_cap', true), '') = 'on' then return new; end if;
  -- Replays of an already-saved client id (offline outbox) hit ON CONFLICT DO NOTHING; don't count them twice.
  if new.id is not null and exists (select 1 from water_entries where id = new.id) then return new; end if;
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
