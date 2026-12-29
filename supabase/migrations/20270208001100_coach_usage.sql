-- Issue 0007: the coach daily limit counted coach_messages, which users can delete (Clear chat) and which
-- are only written after the LLM call (parallel requests all passed). Count every request atomically,
-- before the LLM call, in a table clients can't touch.
create table if not exists public.coach_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);
alter table public.coach_usage enable row level security;
revoke all on public.coach_usage from public, anon, authenticated;

-- Returns the new count for today (UTC). Service role only (called by coach-chat).
create or replace function public.coach_usage_bump(p_user uuid)
returns integer language sql security definer set search_path = public as $$
  insert into coach_usage (user_id, day, count) values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = coach_usage.count + 1
  returning count;
$$;
revoke all on function public.coach_usage_bump(uuid) from public, anon, authenticated;
grant execute on function public.coach_usage_bump(uuid) to service_role;
