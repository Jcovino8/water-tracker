-- 0159: one-tap cheers on goal moments in group chat. Additive. No push (no-spam rule): cheers only show in chat.
-- group_id is copied from the message by a trigger so realtime can filter per group and RLS stays simple.
create table if not exists public.group_message_cheers (
  message_id uuid not null references public.group_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists group_message_cheers_group_idx on public.group_message_cheers (group_id);

create or replace function public.group_message_cheers_fill()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  m record;
begin
  select group_id, user_id, kind, meta into m from group_messages where id = new.message_id;
  -- Only goal system rows about someone else can be cheered.
  if m is null or m.kind <> 'system' or coalesce(m.meta->>'type', '') <> 'goal' or m.user_id is null or m.user_id = new.user_id then
    raise exception 'You can only cheer a friend''s goal.' using errcode = '42501';
  end if;
  new.group_id := m.group_id;
  return new;
end;
$function$;

drop trigger if exists group_message_cheers_fill on public.group_message_cheers;
create trigger group_message_cheers_fill before insert on public.group_message_cheers
  for each row execute function public.group_message_cheers_fill();

alter table public.group_message_cheers enable row level security;

drop policy if exists group_message_cheers_select_members on public.group_message_cheers;
create policy group_message_cheers_select_members on public.group_message_cheers for select to authenticated
  using (public.is_social_group_member(group_id, (select auth.uid())));

drop policy if exists group_message_cheers_insert_own on public.group_message_cheers;
create policy group_message_cheers_insert_own on public.group_message_cheers for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.group_messages gm
                 where gm.id = message_id and gm.kind = 'system' and gm.meta->>'type' = 'goal'
                   and gm.user_id is distinct from (select auth.uid())
                   and public.is_social_group_member(gm.group_id, (select auth.uid())))
  );

drop policy if exists group_message_cheers_delete_own on public.group_message_cheers;
create policy group_message_cheers_delete_own on public.group_message_cheers for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.group_message_cheers from anon;
grant select, insert, delete on public.group_message_cheers to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'group_message_cheers') then
    alter publication supabase_realtime add table public.group_message_cheers;
  end if;
end $$;
