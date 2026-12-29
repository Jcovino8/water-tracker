-- 0049: reports are inserted directly by the client, so the server sets the moderation fields itself,
-- limits how many a person can file per hour (each one pushes to the moderator), and bounds context size.
create or replace function public.guard_report_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  new.status := 'open';
  new.created_at := now();
  new.resolved_at := null;
  new.resolved_by := null;
  new.action := null;
  new.reporter_id := auth.uid();
  if pg_column_size(coalesce(new.context, '{}'::jsonb)) > 8192 then
    raise exception 'That report is too long. Shorten the details and try again.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('report_rate:' || coalesce(auth.uid()::text, '')));
  if (select count(*) from reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You''ve sent a lot of reports. We''ll review them soon.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists reports_guard on public.reports;
create trigger reports_guard before insert on public.reports
  for each row execute function public.guard_report_insert();
