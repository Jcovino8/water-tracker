-- Coach chat history (written only by the coach-chat edge function).
create table if not exists public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists coach_messages_user_idx on public.coach_messages (user_id, created_at desc);
alter table public.coach_messages enable row level security;
drop policy if exists coach_messages_select_own on public.coach_messages;
create policy coach_messages_select_own on public.coach_messages for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists coach_messages_delete_own on public.coach_messages;
create policy coach_messages_delete_own on public.coach_messages for delete to authenticated using ((select auth.uid()) = user_id);
revoke insert, update on public.coach_messages from anon, authenticated;
