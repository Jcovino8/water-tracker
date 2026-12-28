-- Coach long-term memory: short facts the coach chooses to remember, plus a rolling summary of older chat.
create table if not exists public.coach_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  fact text not null check (length(fact) between 3 and 200),
  created_at timestamptz not null default now()
);
create index if not exists coach_memories_user_idx on public.coach_memories (user_id, created_at desc);
alter table public.coach_memories enable row level security;
drop policy if exists coach_memories_select_own on public.coach_memories;
create policy coach_memories_select_own on public.coach_memories for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists coach_memories_delete_own on public.coach_memories;
create policy coach_memories_delete_own on public.coach_memories for delete to authenticated using ((select auth.uid()) = user_id);
-- Writes happen only in the coach-chat function (service role).
revoke insert, update on public.coach_memories from anon, authenticated;

create table if not exists public.coach_chat_summaries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  summary text not null default '',
  through timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.coach_chat_summaries enable row level security;
drop policy if exists coach_chat_summaries_select_own on public.coach_chat_summaries;
create policy coach_chat_summaries_select_own on public.coach_chat_summaries for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists coach_chat_summaries_delete_own on public.coach_chat_summaries;
create policy coach_chat_summaries_delete_own on public.coach_chat_summaries for delete to authenticated using ((select auth.uid()) = user_id);
revoke insert, update on public.coach_chat_summaries from anon, authenticated;
