-- 0171: reports keep no personal details after account deletion or 180 days after closing (5.1.1(v), minimization).
-- Additive: two functions, a BEFORE DELETE trigger on auth.users (any deletion path, including admin deletes),
-- and a daily pg_cron job. context is NOT NULL, so a redacted row keeps {"redacted_at": ...}; kind, reason,
-- status, action and timestamps stay for the audit trail, and user_suspensions.report_id still resolves.

-- Moderator-relevant context keys kept on an OPEN report whose reporter leaves: the reported target and text only.
create or replace function public._report_context_for_review(p_ctx jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
    from jsonb_each(coalesce(p_ctx, '{}'::jsonb)) as e(k, v)
   where k in ('report', 'group_id', 'group_name', 'description', 'photo_url', 'body', 'reply', 'message_id')
$$;

create or replace function public.redact_reports_for_user(p_uid uuid)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int := 0; m int;
begin
  -- Closed reports this person filed or was the subject of: drop the free text and context.
  update reports set details = null, context = jsonb_build_object('redacted_at', now())
   where (reporter_id = p_uid or target_user_id = p_uid) and status <> 'open';
  get diagnostics m = row_count; n := n + m;
  -- Open reports they filed: keep only what a moderator needs (the reported target and text, and their note).
  update reports set context = public._report_context_for_review(context)
   where reporter_id = p_uid and status = 'open';
  get diagnostics m = row_count; n := n + m;
  -- Open reports about them: the reported text was theirs, and there's no one left to act on.
  update reports set context = jsonb_build_object('redacted_at', now())
   where target_user_id = p_uid and reporter_id is distinct from p_uid and status = 'open';
  get diagnostics m = row_count; n := n + m;
  return n;
end $$;
revoke all on function public.redact_reports_for_user(uuid) from public, anon, authenticated;
revoke all on function public._report_context_for_review(jsonb) from public, anon, authenticated;

create or replace function public.redact_reports_on_user_delete()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.redact_reports_for_user(old.id);
  exception when others then
    raise warning 'redact_reports_on_user_delete failed for %: %', old.id, sqlerrm; -- never block a deletion
  end;
  return old;
end $$;
revoke all on function public.redact_reports_on_user_delete() from public, anon, authenticated;

drop trigger if exists auth_users_redact_reports on auth.users;
create trigger auth_users_redact_reports before delete on auth.users
  for each row execute function public.redact_reports_on_user_delete();

-- Daily: closed reports older than 180 days keep only the audit fields.
create or replace function public.redact_closed_reports()
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update reports set details = null, context = jsonb_build_object('redacted_at', now())
   where status <> 'open' and coalesce(resolved_at, created_at) < now() - interval '180 days'
     and (details is not null or not (context ? 'redacted_at'));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.redact_closed_reports() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'redact-closed-reports';
select cron.schedule('redact-closed-reports', '25 8 * * *', 'select public.redact_closed_reports()');
