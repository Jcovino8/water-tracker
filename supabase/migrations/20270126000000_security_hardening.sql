-- Security hardening (audit 2026-12-28).

-- 1) pg_net: best-effort revoke. The net schema is owned by supabase_admin, so this is a no-op on hosted
--    Supabase; it is not exploitable because the net schema is not exposed through the REST API.
revoke all on all functions in schema net from public, anon, authenticated;
revoke usage on schema net from public, anon, authenticated;

-- 2) Remove legacy direct-write policies. All of these actions go through RPCs that enforce the rules
--    (invite codes, friend-request flow, owner checks). The old policies let a user:
--      - insert themselves into any group by id (skipping the invite code),
--      - insert or update a friendship straight to 'accepted' (and then read that person's stats),
--      - remove group members without the RPC's ownership logic.
drop policy if exists "Users can send friendship requests" on public.friendships;
drop policy if exists friendships_insert_own on public.friendships;
drop policy if exists friendships_update_own on public.friendships;
drop policy if exists "Recipients can respond to friendship requests" on public.friendships;
drop policy if exists "Users can delete their own friendships" on public.friendships;
drop policy if exists "Users can view their own friendships" on public.friendships; -- duplicate of friendships_select_own
drop policy if exists "Owners can add group members" on public.social_group_members;
drop policy if exists social_group_members_insert_self_or_owner on public.social_group_members;
drop policy if exists social_group_members_delete_self_or_owner on public.social_group_members;
drop policy if exists "Owners or self can remove group memberships" on public.social_group_members;
drop policy if exists "Users can create groups they own" on public.social_groups;
drop policy if exists social_groups_insert_owner on public.social_groups;
-- Duplicate tracker_settings policies (identical to the *_own versions).
drop policy if exists "Users can delete own tracker settings" on public.tracker_settings;
drop policy if exists "Users can update own tracker settings" on public.tracker_settings;
drop policy if exists "Users can insert own tracker settings" on public.tracker_settings;
drop policy if exists "Users can view own tracker settings" on public.tracker_settings;
drop policy if exists "Users can read their own water entries" on public.water_entries;
drop policy if exists "Users can delete their own water entries" on public.water_entries;

-- 3) Signed-out visitors get no table access at all (RLS already blocked rows; this removes the grants).
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- 4) Functions: signed-out visitors may only check username availability and fetch the push public key.
--    Everything else requires a session. Internal trigger functions aren't callable by anyone.
do $$
declare f record;
begin
  for f in
    select p.oid, p.oid::regprocedure as sig, has_function_privilege('authenticated', p.oid, 'execute') as auth_ok
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') -- skip extension functions
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.auth_ok then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
alter default privileges in schema public revoke execute on functions from public, anon;
grant execute on function public.is_username_available(text) to anon;
grant execute on function public.get_vapid_public_key() to anon;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.cap_goal_adjustment() from authenticated;

-- 5) Pin search_path on helper functions (prevents search-path hijacking).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;

-- 6) Input size limits enforced in the database, not just the UI.
alter table public.profiles drop constraint if exists profiles_display_name_len;
alter table public.profiles add constraint profiles_display_name_len check (display_name is null or char_length(display_name) <= 60);
alter table public.profiles drop constraint if exists profiles_bio_len;
alter table public.profiles add constraint profiles_bio_len check (bio is null or char_length(bio) <= 160);

-- 7) Anti-spam: max 20 chat messages per user per minute.
create or replace function public.limit_group_message_rate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'text' and (select count(*) from group_messages
       where user_id = new.user_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You''re sending messages too fast. Wait a moment.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_group_message_rate() from public, anon, authenticated;
drop trigger if exists limit_group_message_rate on public.group_messages;
create trigger limit_group_message_rate before insert on public.group_messages
  for each row execute function public.limit_group_message_rate();
