-- Recovered from production (supabase_migrations.schema_migrations version 20261228222224) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
alter table public.clubs drop constraint if exists clubs_owner_id_fkey;
alter table public.clubs add constraint clubs_owner_id_fkey foreign key (owner_id) references public.profiles(id) on delete cascade;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null default auth.uid(),
  kind text not null check (kind in ('user','message','coach','bug','other')),
  target_user_id uuid references auth.users(id) on delete set null,
  target_message_id uuid,
  reason text not null check (char_length(reason) between 1 and 80),
  details text check (char_length(details) <= 2000),
  context jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','reviewed','actioned','dismissed')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists reports_select_own on public.reports;
create policy reports_select_own on public.reports for select to authenticated using (reporter_id = auth.uid());
create index if not exists reports_status_idx on public.reports (status, created_at desc);
