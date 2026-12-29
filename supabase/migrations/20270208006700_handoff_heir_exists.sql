-- 0128: deleting a group owner and their heir in one statement failed with 23503 (handoff to an already-deleted user).
-- Live body copied via pg_get_functiondef; only the two heir lookups gain an exists-in-auth.users filter.
CREATE OR REPLACE FUNCTION public.handoff_owned_groups()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; c record; heir uuid;
begin
  for g in select id, photo_url from social_groups where owner_id = old.id loop
    -- The heir must still exist: in a multi-row delete, a member deleted earlier in the same statement keeps
    -- their member row until the cascade at statement end (0128).
    select m.user_id into heir from social_group_members m where m.group_id = g.id and m.user_id <> old.id
       and exists (select 1 from auth.users u where u.id = m.user_id) order by m.created_at limit 1;
    if heir is not null then
      update social_groups
         set owner_id = heir,
             photo_url = case when photo_url like '%/avatars/' || old.id::text || '/%' then null else photo_url end
       where id = g.id;
      update social_group_members set role = 'owner' where group_id = g.id and user_id = heir;
      insert into group_messages (group_id, user_id, kind, body, meta)
      values (g.id, heir, 'system', 'took over as group owner', jsonb_build_object('type', 'owner'));
    end if;
  end loop;

  for c in select id from challenges where creator_id = old.id loop
    select user_id into heir from challenge_members
     where challenge_id = c.id and user_id <> old.id and status = 'joined'
       and exists (select 1 from auth.users u where u.id = challenge_members.user_id)
     order by responded_at nulls last, user_id limit 1;
    if heir is not null then
      update challenges set creator_id = heir where id = c.id;
    end if;
  end loop;
  return old;
end $function$;
