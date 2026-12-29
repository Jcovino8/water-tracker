-- Recovered from production (supabase_migrations.schema_migrations version 20261228142634) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
-- Smart friend search: partial / fuzzy matches on username and display name, ranked by
-- closeness and mutual connections, plus "people you may know" suggestions.
create extension if not exists pg_trgm with schema extensions;
create index if not exists profiles_username_trgm on public.profiles using gin (username extensions.gin_trgm_ops);
create index if not exists profiles_display_name_trgm on public.profiles using gin (lower(display_name) extensions.gin_trgm_ops);

-- Relationship of the caller to another user.
create or replace function public.friend_relation(p_uid uuid, p_other uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when f.status = 'accepted' then 'friend'
                when f.status = 'pending' and f.requester_id = p_uid then 'sent'
                when f.status = 'pending' then 'received' end
      from friendships f
     where (f.requester_id = p_uid and f.addressee_id = p_other) or (f.requester_id = p_other and f.addressee_id = p_uid)
     limit 1), 'none');
$$;
revoke all on function public.friend_relation(uuid, uuid) from public, anon, authenticated;

create or replace function public.search_people(p_q text default '')
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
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
$$;
revoke all on function public.search_people(text) from public, anon;
grant execute on function public.search_people(text) to authenticated;

-- Friend requests by user id (search results include people who haven't picked a username yet).
create or replace function public.send_friend_request_to(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  existing friendships%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_user is null or not exists (select 1 from profiles where id = p_user) then return jsonb_build_object('ok', false, 'error', 'That person can''t be found.'); end if;
  if p_user = uid then return jsonb_build_object('ok', false, 'error', 'That''s you.'); end if;
  if (select count(*) from friendships where requester_id = uid and created_at > now() - interval '1 hour') >= 30 then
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
    else
      update friendships set requester_id = uid, addressee_id = p_user, status = 'pending', updated_at = now() where id = existing.id;
      return jsonb_build_object('ok', true, 'status', 'pending');
    end if;
  end if;
  insert into friendships (requester_id, addressee_id, status) values (uid, p_user, 'pending');
  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$$;
revoke all on function public.send_friend_request_to(uuid) from public, anon;
grant execute on function public.send_friend_request_to(uuid) to authenticated;
