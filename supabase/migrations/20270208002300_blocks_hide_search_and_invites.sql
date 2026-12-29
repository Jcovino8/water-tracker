-- 0060: blocks apply to people search, suggestions and pending group invites. Bodies copied from live.

CREATE OR REPLACE FUNCTION public.search_people(p_q text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  uid uuid := auth.uid();
  q text := lower(trim(regexp_replace(coalesce(p_q, ''), '^@', '')));
  res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  q := left(q, 40);
  with my_friends as (
    select case when requester_id = uid then addressee_id else requester_id end as id
      from friendships where status = 'accepted' and (requester_id = uid or addressee_id = uid)
  ), my_groupmates as (
    select distinct m2.user_id as id, g.name
      from social_group_members m1 join social_group_members m2 on m2.group_id = m1.group_id and m2.user_id <> uid
      join social_groups g on g.id = m1.group_id
     where m1.user_id = uid
  ), cand as (
    select p.id, p.username, p.display_name, p.avatar_url,
           case when q = '' then 0
                when p.username = q then 100
                when p.username like q || '%' then 80
                when lower(p.display_name) like q || '%' or lower(p.display_name) like '% ' || q || '%' then 70
                when p.username like '%' || q || '%' or lower(p.display_name) like '%' || q || '%' then 55
                else 40 * greatest(coalesce(word_similarity(q, p.username), 0), word_similarity(q, lower(p.display_name))) end as score
      from profiles p
     where p.id <> uid
       and not exists (select 1 from user_blocks b where (b.blocker_id = uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = uid))
       and (q = '' and (p.id in (select id from my_groupmates)
                        or p.id in (select case when f.requester_id = mf.id then f.addressee_id else f.requester_id end
                                      from friendships f join my_friends mf on f.status = 'accepted' and (f.requester_id = mf.id or f.addressee_id = mf.id)))
            or length(q) >= 2 and (p.username like '%' || q || '%' or lower(p.display_name) like '%' || q || '%'
                                   or coalesce(word_similarity(q, p.username), 0) >= 0.4 or word_similarity(q, lower(p.display_name)) >= 0.4))
  ), ranked as (
    select c.*, public.friend_relation(uid, c.id) as relation,
           (select count(*) from friendships f join my_friends mf on (f.requester_id = mf.id and f.addressee_id = c.id) or (f.addressee_id = mf.id and f.requester_id = c.id)
             where f.status = 'accepted')::int as mutual,
           (select name from my_groupmates gm where gm.id = c.id limit 1) as group_name
      from cand c
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url,
                                               'relation', relation, 'mutual', mutual, 'group_name', group_name)
                            order by score + least(mutual, 5) * 3 + case when group_name is not null then 6 else 0 end desc, display_name), '[]'::jsonb)
    into res
    from (select * from ranked where q <> '' or relation = 'none'
          order by score + least(mutual, 5) * 3 + case when group_name is not null then 6 else 0 end desc, display_name limit 12) s;
  return res;
end;
$function$;

CREATE OR REPLACE FUNCTION public.block_user(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null or p_user is null or p_user = auth.uid() then raise exception 'Invalid user'; end if;
  insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  delete from friendships where (requester_id = auth.uid() and addressee_id = p_user) or (requester_id = p_user and addressee_id = auth.uid());
  update group_invites set status = 'declined', responded_at = now()
   where status = 'pending' and ((inviter_id = auth.uid() and invitee_id = p_user) or (inviter_id = p_user and invitee_id = auth.uid()));
end $function$;

CREATE OR REPLACE FUNCTION public.get_my_group_invites()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'group_id', g.id, 'name', g.name, 'photo_url', g.photo_url,
    'member_count', (select count(*) from social_group_members m where m.group_id = g.id),
    'inviter', coalesce(nullif(p.display_name, ''), p.username, 'A friend'), 'inviter_avatar', p.avatar_url, 'created_at', i.created_at
  ) order by i.created_at desc), '[]'::jsonb)
  from group_invites i join social_groups g on g.id = i.group_id left join profiles p on p.id = i.inviter_id
  where i.invitee_id = auth.uid() and i.status = 'pending'
    and not exists (select 1 from user_blocks b where (b.blocker_id = auth.uid() and b.blocked_id = i.inviter_id) or (b.blocker_id = i.inviter_id and b.blocked_id = auth.uid()));
$function$;

