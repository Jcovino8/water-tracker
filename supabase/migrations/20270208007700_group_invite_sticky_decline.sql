-- 0152: a declined group invite sticks for 30 days. invite_to_group copied from live with the check added.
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
    if exists (select 1 from group_invites gi where gi.group_id = p_group_id and gi.invitee_id = t and gi.status = 'declined'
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
