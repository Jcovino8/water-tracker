-- 0018: Sign in with Apple refresh tokens, kept only so account deletion can revoke them
-- (Apple: apps with Sign in with Apple should revoke user tokens on account deletion).
-- Service-role only: RLS on with no policies, no grants to anon/authenticated. Additive.
create table if not exists public.apple_siwa_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.apple_siwa_tokens enable row level security;
revoke all on public.apple_siwa_tokens from anon, authenticated;
