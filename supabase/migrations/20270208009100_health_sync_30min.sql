-- Wearable sync every 30 min while the user is awake; during their quiet hours, at most every 3 hours.
create or replace function public.health_sync_due(p_limit int default 50)
returns setof uuid language sql stable security definer set search_path = public as $$
  with c as (
    select hc.user_id, hc.last_sync_at,
           (now() at time zone coalesce(p.timezone, 'America/New_York'))::time t,
           coalesce(cs.quiet_start, '21:30'::time) qs, coalesce(cs.quiet_end, '08:00'::time) qe
    from health_connections hc
    left join profiles p on p.id = hc.user_id
    left join coach_settings cs on cs.user_id = hc.user_id
    where hc.provider = 'whoop'
  ), q as (
    select *, case when qs = qe then false when qs > qe then t >= qs or t < qe else t >= qs and t < qe end quiet from c
  )
  select user_id from q
  where last_sync_at is null or last_sync_at < now() - case when quiet then interval '3 hours' else interval '25 minutes' end
  order by last_sync_at asc nulls first limit p_limit;
$$;
revoke all on function public.health_sync_due(int) from public, anon, authenticated;
grant execute on function public.health_sync_due(int) to service_role;
select cron.alter_job((select jobid from cron.job where jobname = 'health-sync'), schedule := '7,37 * * * *');
