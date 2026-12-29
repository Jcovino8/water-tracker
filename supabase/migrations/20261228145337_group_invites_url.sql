-- Recovered from production (supabase_migrations.schema_migrations version 20261228145337) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
-- Invite friends to a group from inside the app (no codes). Invitees accept or decline.
create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.social_groups(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index if not exists group_invites_one_pending on public.group_invites (group_id, invitee_id) where status = 'pending';
create index if not exists group_invites_invitee on public.group_invites (invitee_id, status);
alter table public.group_invites enable row level security;
drop policy if exists group_invites_read_own on public.group_invites;
create policy group_invites_read_own on public.group_invites for select to authenticated
  using ((select auth.uid()) in (invitee_id, inviter_id));
-- Writes only through the functions below.

do $$ begin alter publication supabase_realtime add table public.group_invites; exception when duplicate_object then null; end $$;

-- Invite one or more friends. Caller must be a member; invitees must be accepted friends and not already members.
create or replace function public.invite_to_group(p_group_id uuid, p_user_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int := 0; t uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re not in that group.');
  end if;
  if coalesce(array_length(p_user_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'Pick at least one friend.'); end if;
  if array_length(p_user_ids, 1) > 25 then return jsonb_build_object('ok', false, 'error', 'Invite up to 25 at a time.'); end if;
  if (select count(*) from group_invites where inviter_id = uid and created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little. Try again later.');
  end if;
  foreach t in array p_user_ids loop
    continue when t = uid;
    continue when exists (select 1 from social_group_members where group_id = p_group_id and user_id = t);
    continue when not exists (select 1 from friendships where status = 'accepted'
                               and ((requester_id = uid and addressee_id = t) or (requester_id = t and addressee_id = uid)));
    insert into group_invites (group_id, inviter_id, invitee_id) values (p_group_id, uid, t)
    on conflict (group_id, invitee_id) where status = 'pending' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'invited', n);
end;
$$;
revoke all on function public.invite_to_group(uuid, uuid[]) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid[]) to authenticated;

create or replace function public.get_my_group_invites()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'group_id', g.id, 'name', g.name, 'photo_url', g.photo_url,
    'member_count', (select count(*) from social_group_members m where m.group_id = g.id),
    'inviter', coalesce(nullif(p.display_name, ''), p.username, 'A friend'), 'inviter_avatar', p.avatar_url, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from group_invites i join social_groups g on g.id = i.group_id left join profiles p on p.id = i.inviter_id
  where i.invitee_id = auth.uid() and i.status = 'pending';
$$;
revoke all on function public.get_my_group_invites() from public, anon;
grant execute on function public.get_my_group_invites() to authenticated;

create or replace function public.respond_group_invite(p_invite_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); inv group_invites%rowtype; gname text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from group_invites where id = p_invite_id and invitee_id = uid and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'That invite is no longer available.'); end if;
  update group_invites set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = inv.id;
  select name into gname from social_groups where id = inv.group_id;
  if p_accept then
    insert into social_group_members (group_id, user_id, role) values (inv.group_id, uid, 'member') on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true, 'group_id', inv.group_id, 'name', gname, 'accepted', p_accept);
end;
$$;
revoke all on function public.respond_group_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_group_invite(uuid, boolean) to authenticated;

-- Badge: pending friend requests + pending group invites.
create or replace function public.get_incoming_request_count()
returns int language sql stable security definer set search_path = public as $$
  select ((select count(*) from friendships where addressee_id = auth.uid() and status = 'pending')
        + (select count(*) from group_invites where invitee_id = auth.uid() and status = 'pending'))::int;
$$;

-- Push to the invitee.
create or replace function public.notify_group_invite()
returns trigger language plpgsql security definer set search_path = public as $$
declare nid uuid; who text; gname text;
begin
  if new.status <> 'pending' then return new; end if;
  if not exists (select 1 from push_subscriptions where user_id = new.invitee_id) then return new; end if;
  select coalesce(nullif(display_name, ''), username, 'A friend') into who from profiles where id = new.inviter_id;
  select name into gname from social_groups where id = new.group_id;
  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (new.invitee_id, 'group_invite', 'Group invite', format('%s invited you to join %s.', left(coalesce(who, 'A friend'), 40), left(coalesce(gname, 'a group'), 40)),
          '/social?tab=groups', (now() at time zone public.user_tz(new.invitee_id))::date, new.inviter_id)
  returning id into nid;
  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'group invite notification failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.notify_group_invite() from public, anon, authenticated;
drop trigger if exists notify_group_invite on public.group_invites;
create trigger notify_group_invite after insert on public.group_invites for each row execute function public.notify_group_invite();

do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
begin
  if position('''group_invite''' in def) = 0 then
    execute replace(def, $r$'creatine')$r$, $r$'creatine', 'group_invite')$r$);
  end if;
end $$;
