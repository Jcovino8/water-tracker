-- Recovered from production (supabase_migrations.schema_migrations version 20261229003422) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create or replace function public.handoff_owned_groups() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; heir uuid;
begin
  for g in select id from social_groups where owner_id = old.id loop
    select user_id into heir from social_group_members where group_id = g.id and user_id <> old.id order by created_at limit 1;
    if heir is not null then
      update social_groups set owner_id = heir where id = g.id;
      update social_group_members set role = 'owner' where group_id = g.id and user_id = heir;
    end if;
  end loop;
  return old;
end $$;
drop trigger if exists auth_users_handoff_groups on auth.users;
create trigger auth_users_handoff_groups before delete on auth.users for each row execute function public.handoff_owned_groups();
