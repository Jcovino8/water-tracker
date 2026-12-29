-- 0034: moderator tools for user reports (Guideline 1.2). Additive only.
-- Moderator = app_secrets.moderator_user_id, plus any ids in app_secrets.extra_moderator_ids (comma separated, optional).

alter table public.reports add column if not exists resolved_at timestamptz;
alter table public.reports add column if not exists resolved_by uuid references auth.users(id) on delete set null;
alter table public.reports add column if not exists action text;

-- Suspensions live in their own table so a user can't clear their own flag through the profiles update policy.
create table if not exists public.user_suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  suspended_at timestamptz not null default now(),
  report_id uuid references public.reports(id) on delete set null,
  reason text
);
alter table public.user_suspensions enable row level security;
revoke all on public.user_suspensions from anon, authenticated;

create or replace function public.is_moderator(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_uid is not null and (
    p_uid::text = (select value from app_secrets where key = 'moderator_user_id')
    or p_uid::text = any (string_to_array(coalesce((select value from app_secrets where key = 'extra_moderator_ids'), ''), ','))
  )
$$;

create or replace function public.is_suspended(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_uid is not null and exists (select 1 from user_suspensions where user_id = p_uid)
$$;

create or replace function public.am_i_moderator()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_moderator(auth.uid())
$$;

-- Block social writes made by a suspended user (the acting user, so moderator and system writes still work).
create or replace function public.block_suspended_writes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_suspended(auth.uid()) then return new; end if;
  -- Each branch reads only its own table's columns (plpgsql resolves NEW fields per statement).
  if tg_table_name = 'group_messages' then
    if new.kind is distinct from 'text' then return new; end if;
  elsif tg_table_name = 'coach_notifications' then
    if new.kind is distinct from 'nudge' or new.sender_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'friendships' then
    if new.status is distinct from 'pending' or new.requester_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'profiles' then
    if new.display_name is not distinct from old.display_name and new.bio is not distinct from old.bio
       and new.avatar_url is not distinct from old.avatar_url and new.username is not distinct from old.username then return new; end if;
  elsif tg_table_name = 'social_groups' and tg_op = 'UPDATE' then
    if new.name is not distinct from old.name and new.description is not distinct from old.description
       and new.photo_url is not distinct from old.photo_url then return new; end if;
  end if;
  raise exception 'Your account is suspended for breaking the community rules.' using errcode = '42501';
end $$;

drop trigger if exists block_suspended_writes on public.group_messages;
create trigger block_suspended_writes before insert on public.group_messages for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.friendships;
create trigger block_suspended_writes before insert or update on public.friendships for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.group_invites;
create trigger block_suspended_writes before insert on public.group_invites for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.coach_notifications;
create trigger block_suspended_writes before insert on public.coach_notifications for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.profiles;
create trigger block_suspended_writes before update on public.profiles for each row execute function public.block_suspended_writes();
drop trigger if exists block_suspended_writes on public.social_groups;
create trigger block_suspended_writes before insert or update on public.social_groups for each row execute function public.block_suspended_writes();

create or replace function public.mod_list_reports(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator(auth.uid()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(row order by (row->>'created_at') desc) from (
      select jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'reason', r.reason, 'details', r.details, 'context', r.context,
        'status', r.status, 'action', r.action, 'created_at', r.created_at, 'resolved_at', r.resolved_at,
        'reporter_id', r.reporter_id,
        'target_user', case when tu.id is null then null else jsonb_build_object(
          'id', tu.id, 'display_name', tu.display_name, 'username', tu.username, 'bio', tu.bio,
          'avatar_url', tu.avatar_url, 'suspended', public.is_suspended(tu.id)) end,
        'message', case when m.id is null then null else jsonb_build_object(
          'id', m.id, 'body', m.body, 'group_id', m.group_id, 'created_at', m.created_at, 'user_id', m.user_id) end,
        'group', case when g.id is null then null else jsonb_build_object('id', g.id, 'name', g.name, 'photo_url', g.photo_url) end
      ) as row
      from reports r
      left join group_messages m on m.id = r.target_message_id
      left join profiles tu on tu.id = coalesce(r.target_user_id, m.user_id)
      left join social_groups g on g.id = coalesce(m.group_id, case when (r.context->>'group_id') ~* '^[0-9a-f-]{36}$' then (r.context->>'group_id')::uuid end)
      where case when p_status = 'open' then r.status in ('open', 'reviewed')
                 when p_status = 'all' then true
                 else r.status not in ('open', 'reviewed') end
      order by r.created_at desc
      limit 200
    ) s), '[]'::jsonb);
end $$;

create or replace function public.mod_resolve_report(p_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r reports%rowtype; m group_messages%rowtype; target uuid; gid uuid;
begin
  if not public.is_moderator(auth.uid()) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into r from reports where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'That report is gone.'); end if;
  if r.target_message_id is not null then select * into m from group_messages where id = r.target_message_id; end if;
  target := coalesce(r.target_user_id, m.user_id);
  gid := coalesce(m.group_id, case when (r.context->>'group_id') ~* '^[0-9a-f-]{36}$' then (r.context->>'group_id')::uuid end);

  if p_action = 'dismiss' then
    null;
  elsif p_action = 'remove_message' then
    if m.id is null then return jsonb_build_object('ok', false, 'error', 'That message is already gone.'); end if;
    delete from group_messages where id = m.id;
  elsif p_action = 'clear_profile' then
    if target is null then return jsonb_build_object('ok', false, 'error', 'No user on this report.'); end if;
    update profiles set bio = '', avatar_url = null, display_name = 'Fathom user' where id = target;
  elsif p_action = 'suspend_user' then
    if target is null then return jsonb_build_object('ok', false, 'error', 'No user on this report.'); end if;
    if public.is_moderator(target) then return jsonb_build_object('ok', false, 'error', 'You can''t suspend a moderator.'); end if;
    insert into user_suspensions (user_id, report_id, reason) values (target, r.id, r.reason)
    on conflict (user_id) do nothing;
    update friendships set status = 'declined', updated_at = now() where requester_id = target and status = 'pending';
    update group_invites set status = 'declined', responded_at = now() where inviter_id = target and status = 'pending';
  elsif p_action = 'unsuspend_user' then
    delete from user_suspensions where user_id = target;
  elsif p_action = 'remove_group_photo' then
    if gid is null then return jsonb_build_object('ok', false, 'error', 'No group on this report.'); end if;
    update social_groups set photo_url = null where id = gid;
  else
    return jsonb_build_object('ok', false, 'error', 'Unknown action.');
  end if;

  update reports set status = case when p_action = 'dismiss' then 'dismissed' else 'actioned' end,
    action = case when action is null or p_action = 'dismiss' then p_action else action || ',' || p_action end,
    resolved_at = now(), resolved_by = auth.uid()
  where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.mod_list_reports(text) from public, anon;
revoke all on function public.mod_resolve_report(uuid, text) from public, anon;
revoke all on function public.is_moderator(uuid) from public, anon, authenticated;
revoke all on function public.is_suspended(uuid) from public, anon, authenticated;
grant execute on function public.mod_list_reports(text) to authenticated;
grant execute on function public.mod_resolve_report(uuid, text) to authenticated;
grant execute on function public.am_i_moderator() to authenticated;

-- Report pushes open the moderation page.
create or replace function public.notify_new_report()
returns trigger language plpgsql security definer set search_path = public as $$
declare mod uuid; nid uuid; secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  begin mod := (select value from app_secrets where key = 'moderator_user_id')::uuid; exception when others then mod := null; end;
  if mod is null then return new; end if;
  insert into coach_notifications (user_id, kind, title, body, url, local_day)
  values (mod, 'report', 'New report: ' || new.kind, left(new.reason || coalesce(' · ' || new.details, ''), 160), '/moderation', (now() at time zone public.user_tz(mod))::date)
  returning id into nid;
  perform net.http_post(url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type','application/json','x-coach-secret',secret),
    body := jsonb_build_object('action','notify','id',nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'report notification failed: %', sqlerrm; return new;
end $$;
