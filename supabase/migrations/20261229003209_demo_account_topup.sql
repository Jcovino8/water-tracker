-- Recovered from production (supabase_migrations.schema_migrations version 20261229003209) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create or replace function public.demo_topup() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u record; k int; base timestamptz; tz text := 'America/New_York';
begin
  base := (date_trunc('day', now() at time zone tz) - interval '1 day') at time zone tz;
  alter table public.water_entries disable trigger water_entries_time_guard;
  for u in select id from auth.users where email in ('appreview@fathom.app','sam.demo@fathom.app','priya.demo@fathom.app','marcus.demo@fathom.app') loop
    if not exists (select 1 from water_entries where user_id = u.id and created_at >= base and created_at < base + interval '1 day') then
      for k in 0..(3 + (extract(doy from base)::int + length(u.id::text)) % 2) loop
        insert into water_entries (user_id, amount_oz, volume_oz, source, bottle_name, drink_type, created_at)
        values (u.id, 24, 24, case when k % 2 = 0 then 'nfc' else 'manual' end, 'Everyday bottle', 'water', base + make_interval(hours => 8 + k * 3, mins => (k * 13) % 50));
      end loop;
    end if;
  end loop;
  alter table public.water_entries enable trigger water_entries_time_guard;
end $$;
revoke execute on function public.demo_topup() from public, anon, authenticated;
select cron.unschedule('demo-topup') where exists (select 1 from cron.job where jobname='demo-topup');
select cron.schedule('demo-topup', '15 9 * * *', 'select public.demo_topup()');
