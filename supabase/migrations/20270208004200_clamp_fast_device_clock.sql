-- 0079: a phone whose clock runs more than 10 minutes fast couldn't log a drink. logWater sends the device time
-- and guard_water_entry_time rejects manual entries over 10 minutes in the future.
-- Clamp a future created_at (up to 12 h ahead) to the server's now() before anything else reads it.
-- The trigger name sorts before water_entries_aa_local_day so local_day is computed from the clamped time.
-- Beyond 12 h the existing guard still rejects (23514), and the client shows "Check your phone's date and time".

create or replace function public.clamp_future_water_entry_time()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.created_at > now() and new.created_at <= now() + interval '12 hours' then
    new.created_at := now();
  end if;
  return new;
end $function$;

revoke execute on function public.clamp_future_water_entry_time() from public, anon, authenticated;

drop trigger if exists water_entries_a0_clock_clamp on public.water_entries;
create trigger water_entries_a0_clock_clamp before insert on public.water_entries
  for each row execute function public.clamp_future_water_entry_time();
