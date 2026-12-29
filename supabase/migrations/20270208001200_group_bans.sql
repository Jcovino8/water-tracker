-- Issue 0008: a removed member could rejoin at once with the same code, and a user the owner blocked
-- could join with the code or an invite. Removal now records a ban; joins check bans and owner blocks.
-- The owner can let someone back by inviting them (accepting an owner's invite lifts the ban).
create table if not exists public.social_group_bans (
  group_id uuid not null references public.social_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.social_group_bans enable row level security;
revoke all on public.social_group_bans from public, anon, authenticated;

-- True when p_user may not join p_group: removed by the owner, or blocked with the owner either way.
create or replace function public._group_join_refused(p_group uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from social_group_bans b where b.group_id = p_group and b.user_id = p_user)
      or exists (select 1 from social_groups g join user_blocks ub
                   on (ub.blocker_id = g.owner_id and ub.blocked_id = p_user) or (ub.blocker_id = p_user and ub.blocked_id = g.owner_id)
                 where g.id = p_group);
$$;
revoke all on function public._group_join_refused(uuid, uuid) from public, anon, authenticated;

create or replace function public.remove_group_member(p_group_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  if not exists (select 1 from social_groups where id = p_group_id and owner_id = auth.uid()) or p_user_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'Not allowed.');
  end if;
  delete from social_group_members where group_id = p_group_id and user_id = p_user_id;
  insert into social_group_bans (group_id, user_id, banned_by) values (p_group_id, p_user_id, auth.uid())
  on conflict (group_id, user_id) do nothing;
  update group_invites set status = 'declined', responded_at = now()
   where group_id = p_group_id and invitee_id = p_user_id and status = 'pending';
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.join_social_group(p_code text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  uid uuid := auth.uid();
  gid uuid;
  gname text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select id, name into gid, gname from social_groups where join_code = upper(trim(p_code));
  if gid is null then return jsonb_build_object('ok', false, 'error', 'That code doesn''t match a group.'); end if;
  if exists (select 1 from social_group_members where group_id = gid and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re already in ' || gname || '.');
  end if;
  if public._group_join_refused(gid, uid) then
    return jsonb_build_object('ok', false, 'error', 'You can''t join this group.');
  end if;
  insert into social_group_members (group_id, user_id, role) values (gid, uid, 'member');
  return jsonb_build_object('ok', true, 'id', gid, 'name', gname);
end;
$function$;

create or replace function public.respond_group_invite(p_invite_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid(); inv group_invites%rowtype; gname text; v_owner uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from group_invites where id = p_invite_id and invitee_id = uid and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'That invite is no longer available.'); end if;
  select name, owner_id into gname, v_owner from social_groups where id = inv.group_id;
  if p_accept then
    -- An invite from the owner lifts a removal; one from another member doesn't. Blocks always refuse.
    if inv.inviter_id = v_owner then delete from social_group_bans where group_id = inv.group_id and user_id = uid; end if;
    if public._group_join_refused(inv.group_id, uid) then
      update group_invites set status = 'declined', responded_at = now() where id = inv.id;
      return jsonb_build_object('ok', false, 'error', 'You can''t join this group.');
    end if;
  end if;
  update group_invites set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = inv.id;
  if p_accept then
    insert into social_group_members (group_id, user_id, role) values (inv.group_id, uid, 'member') on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true, 'group_id', inv.group_id, 'name', gname, 'accepted', p_accept);
end;
$function$;

-- Members other than the owner can't re-invite someone the owner removed, or anyone blocked with the owner.
create or replace function public.invite_to_group(p_group_id uuid, p_user_ids uuid[])
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid(); n int := 0; t uuid; v_owner uuid;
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
  select owner_id into v_owner from social_groups where id = p_group_id;
  foreach t in array p_user_ids loop
    continue when t = uid;
    continue when exists (select 1 from social_group_members where group_id = p_group_id and user_id = t);
    continue when not exists (select 1 from friendships where status = 'accepted'
                               and ((requester_id = uid and addressee_id = t) or (requester_id = t and addressee_id = uid)));
    continue when uid <> v_owner and exists (select 1 from social_group_bans where group_id = p_group_id and user_id = t);
    continue when exists (select 1 from user_blocks where (blocker_id = v_owner and blocked_id = t) or (blocker_id = t and blocked_id = v_owner));
    insert into group_invites (group_id, inviter_id, invitee_id) values (p_group_id, uid, t)
    on conflict (group_id, invitee_id) where status = 'pending' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'invited', n);
end;
$function$;
