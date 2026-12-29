-- Recovered from production (supabase_migrations.schema_migrations version 20261228232430) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists user_blocks_own on public.user_blocks;
create policy user_blocks_own on public.user_blocks for all to authenticated using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

-- Block: record it, end any friendship, and cancel pending requests.
create or replace function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or p_user is null or p_user = auth.uid() then raise exception 'Invalid user'; end if;
  insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  delete from friendships where (requester_id = auth.uid() and addressee_id = p_user) or (requester_id = p_user and addressee_id = auth.uid());
end $$;
create or replace function public.unblock_user(p_user uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
$$;
grant execute on function public.block_user(uuid), public.unblock_user(uuid) to authenticated;

-- No friend requests between people where either has blocked the other.
create or replace function public.friendships_block_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from user_blocks where (blocker_id = new.requester_id and blocked_id = new.addressee_id) or (blocker_id = new.addressee_id and blocked_id = new.requester_id)) then
    raise exception 'You can''t add this person.';
  end if;
  return new;
end $$;
drop trigger if exists friendships_block_guard on public.friendships;
create trigger friendships_block_guard before insert on public.friendships for each row execute function public.friendships_block_guard();

-- Objectionable-content filter: mask a list of slurs and severe profanity in chat and public profile text.
create or replace function public.mask_objectionable(t text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare w text; out text := t;
begin
  if t is null then return t; end if;
  foreach w in array array['fuck','shit','bitch','cunt','nigger','nigga','faggot','fag','retard','whore','slut','dick','pussy','asshole','kike','spic','chink','tranny','rape']
  loop
    out := regexp_replace(out, '(?i)\m' || w || '\w*', repeat('*', length(w)), 'g');
  end loop;
  return out;
end $$;
create or replace function public.group_messages_filter() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin new.body := mask_objectionable(new.body); return new; end $$;
drop trigger if exists group_messages_filter on public.group_messages;
create trigger group_messages_filter before insert or update of body on public.group_messages for each row execute function public.group_messages_filter();
create or replace function public.profiles_filter() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin new.display_name := mask_objectionable(new.display_name); new.bio := mask_objectionable(new.bio); return new; end $$;
drop trigger if exists profiles_filter on public.profiles;
create trigger profiles_filter before insert or update of display_name, bio on public.profiles for each row execute function public.profiles_filter();
