-- Recovered from production (supabase_migrations.schema_migrations version 20261229000548) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
insert into app_secrets (key, value) values ('moderator_user_id', '31e28ef2-2f61-47f4-ae12-f79b5ea41e41') on conflict (key) do update set value = excluded.value;
create or replace function public.notify_new_report() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare mod uuid; nid uuid; secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  begin mod := (select value from app_secrets where key = 'moderator_user_id')::uuid; exception when others then mod := null; end;
  if mod is null then return new; end if;
  insert into coach_notifications (user_id, kind, title, body, url, local_day)
  values (mod, 'report', 'New report: ' || new.kind, left(new.reason || coalesce(' · ' || new.details, ''), 160), '/', (now() at time zone public.user_tz(mod))::date)
  returning id into nid;
  perform net.http_post(url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type','application/json','x-coach-secret',secret),
    body := jsonb_build_object('action','notify','id',nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'report notification failed: %', sqlerrm; return new;
end $$;
drop trigger if exists reports_notify on public.reports;
create trigger reports_notify after insert on public.reports for each row execute function public.notify_new_report();
