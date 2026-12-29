-- 0077: when an account is deleted, groups were already handed to the earliest-joined member by
-- auth_users_handoff_groups (live since before the repo tracked it, see 0080a). This version also:
--  - posts a system message in each handed-off group ("<heir> took over as group owner"),
--  - clears a group photo stored under the deleted user's avatars/<uid>/ folder (delete-account removes it),
--  - hands challenges the user created to the earliest joined participant instead of cascading them away.
-- Solo groups and challenges nobody else joined still cascade as before.

CREATE OR REPLACE FUNCTION public.handoff_owned_groups()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; c record; heir uuid;
begin
  for g in select id, photo_url from social_groups where owner_id = old.id loop
    select user_id into heir from social_group_members where group_id = g.id and user_id <> old.id order by created_at limit 1;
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
     order by responded_at nulls last, user_id limit 1;
    if heir is not null then
      update challenges set creator_id = heir where id = c.id;
    end if;
  end loop;
  return old;
end $function$;

-- Trigger function only (0013 grant hygiene).
revoke execute on function public.handoff_owned_groups() from public, anon, authenticated;

-- Keep the repo in step with live (0080a): the trigger already exists there.
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'auth_users_handoff_groups' and tgrelid = 'auth.users'::regclass) then
    create trigger auth_users_handoff_groups before delete on auth.users for each row execute function public.handoff_owned_groups();
  end if;
end $$;
