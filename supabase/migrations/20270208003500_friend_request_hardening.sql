-- 0094: one friend-request code path with one rate limit; a decline sticks for 30 days for the requester;
-- mutual requests can't race into two rows. Bodies copied from live; changes are marked.
CREATE OR REPLACE FUNCTION public.send_friend_request_to(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  existing friendships%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_user is null or not exists (select 1 from profiles where id = p_user) then return jsonb_build_object('ok', false, 'error', 'That person can''t be found.'); end if;
  if p_user = uid then return jsonb_build_object('ok', false, 'error', 'That''s you.'); end if;
  -- 0094: serialise the pair so A->B and B->A at the same moment can't both insert.
  perform pg_advisory_xact_lock(hashtext('friend:' || least(uid, p_user)::text || greatest(uid, p_user)::text));
  -- 0094: count re-requests too (they update a row instead of inserting one).
  if (select count(*) from friendships where requester_id = uid
        and (created_at > now() - interval '1 hour' or updated_at > now() - interval '1 hour')) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little. Try again later.');
  end if;
  select * into existing from friendships
   where (requester_id = uid and addressee_id = p_user) or (requester_id = p_user and addressee_id = uid) limit 1;
  if found then
    if existing.status = 'accepted' then return jsonb_build_object('ok', false, 'error', 'You''re already friends.');
    elsif existing.status = 'pending' and existing.addressee_id = uid then
      update friendships set status = 'accepted', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'accepted');
    elsif existing.status = 'pending' then return jsonb_build_object('ok', false, 'error', 'Request already sent.');
    elsif existing.status = 'declined' and existing.requester_id = uid and existing.updated_at > now() - interval '30 days' then
      -- 0094: a decline sticks. Look the same to the sender, but change nothing and send no push.
      return jsonb_build_object('ok', true, 'status', 'pending');
    else
      update friendships set requester_id = uid, addressee_id = p_user, status = 'pending', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'pending');
    end if;
  end if;
  insert into friendships (requester_id, addressee_id, status) values (uid, p_user, 'pending');
  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$function$;

-- 0094: the username variant had no rate limit; it now resolves the name and uses the same path.
CREATE OR REPLACE FUNCTION public.send_friend_request(p_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  target uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select id into target from profiles where username = lower(trim(p_username));
  if target is null then return jsonb_build_object('ok', false, 'error', 'No one with that username.'); end if;
  return public.send_friend_request_to(target);
end;
$function$;

-- 0094: one row per pair regardless of direction (0 reverse duplicates live when written).
create unique index if not exists friendships_unique_unordered_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
