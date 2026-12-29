-- 0163: removals and refusals no longer write fake 'declined' invites (which made the owner's re-invite silently
-- stick under 0152), the owner can lift a removal by re-inviting, and a code join settles pending invites.
-- Bodies copied from live pg_get_functiondef; signatures and grants are unchanged.

CREATE OR REPLACE FUNCTION public.remove_group_member(p_group_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from social_groups where id = p_group_id and owner_id = auth.uid()) or p_user_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'Not allowed.');
  end if;
  delete from social_group_members where group_id = p_group_id and user_id = p_user_id;
  insert into social_group_bans (group_id, user_id, banned_by) values (p_group_id, p_user_id, auth.uid())
  on conflict (group_id, user_id) do nothing;
  -- 0163: drop their pending invites. Marking them 'declined' looked like their own decline and made the
  -- owner's later re-invite silently stick for 30 days (0152).
  delete from group_invites where group_id = p_group_id and invitee_id = p_user_id and status = 'pending';
  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_group_invite(p_invite_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      delete from group_invites where id = inv.id;  -- 0163: a refusal isn't the invitee's decline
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

CREATE OR REPLACE FUNCTION public.invite_to_group(p_group_id uuid, p_user_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- A decline sticks for 30 days, from any member (0152, like friend requests in 0094). The inviter sees the
    -- same result as a sent invite, and no row or push is made.
    -- The owner re-inviting someone they removed is lifting the removal on purpose, so it isn't sticky (0163).
    if not (uid = v_owner and exists (select 1 from social_group_bans where group_id = p_group_id and user_id = t))
       and exists (select 1 from group_invites gi where gi.group_id = p_group_id and gi.invitee_id = t and gi.status = 'declined'
                and coalesce(gi.responded_at, gi.created_at) > now() - interval '30 days') then
      n := n + 1; continue;
    end if;
    insert into group_invites (group_id, inviter_id, invitee_id) values (p_group_id, uid, t)
    on conflict (group_id, invitee_id) where status = 'pending' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'invited', n);
end;
$function$;

CREATE OR REPLACE FUNCTION public.join_social_group(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  gid uuid;
  gname text;
  misses int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- Wrong codes are rate limited per account (0151): 20 misses in a rolling hour, then no more lookups for a while.
  select coalesce(sum(a.misses), 0) into misses from group_join_misses a where a.user_id = uid and a.bucket > now() - interval '1 hour';
  if misses >= 20 then return jsonb_build_object('ok', false, 'error', 'Too many tries. Try again later.'); end if;
  select id, name into gid, gname from social_groups where join_code = upper(trim(p_code));
  if gid is null then
    insert into group_join_misses as m (user_id, bucket, misses) values (uid, date_trunc('minute', now()), 1)
      on conflict (user_id, bucket) do update set misses = m.misses + 1;
    delete from group_join_misses where user_id = uid and bucket < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'error', 'That code doesn''t match a group.');
  end if;
  if exists (select 1 from social_group_members where group_id = gid and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re already in ' || gname || '.');
  end if;
  if public._group_join_refused(gid, uid) then
    return jsonb_build_object('ok', false, 'error', 'You can''t join this group.');
  end if;
  insert into social_group_members (group_id, user_id, role) values (gid, uid, 'member');
  -- 0163: joining by code settles any invite to this group still waiting in the inbox.
  update group_invites set status = 'accepted', responded_at = now() where group_id = gid and invitee_id = uid and status = 'pending';
  return jsonb_build_object('ok', true, 'id', gid, 'name', gname);
end;
$function$;
