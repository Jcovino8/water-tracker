-- 0122: search_people matched the query with LIKE without escaping, so '%%' or '__' listed every profile.
-- Now it uses literal strpos/starts_with matching and needs at least 2 letters or digits. Same signature, ranking and output.
create or replace function public.search_people(p_q text DEFAULT ''::text)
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
  -- Literal matching only, and at least 2 letters or digits, so % and _ can't list everyone (0122).
  if q <> '' and length(regexp_replace(q, '[^[:alnum:]]', '', 'g')) < 2 then return '[]'::jsonb; end if;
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
                when starts_with(p.username, q) then 80
                when starts_with(lower(p.display_name), q) or strpos(lower(p.display_name), ' ' || q) > 0 then 70
                when strpos(p.username, q) > 0 or strpos(lower(p.display_name), q) > 0 then 55
                else 40 * greatest(coalesce(word_similarity(q, p.username), 0), word_similarity(q, lower(p.display_name))) end as score
      from profiles p
     where p.id <> uid
       and not exists (select 1 from user_blocks b where (b.blocker_id = uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = uid))
       and (q = '' and (p.id in (select id from my_groupmates)
                        or p.id in (select case when f.requester_id = mf.id then f.addressee_id else f.requester_id end
                                      from friendships f join my_friends mf on f.status = 'accepted' and (f.requester_id = mf.id or f.addressee_id = mf.id)))
            or length(q) >= 2 and (strpos(p.username, q) > 0 or strpos(lower(p.display_name), q) > 0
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
$function$
;
