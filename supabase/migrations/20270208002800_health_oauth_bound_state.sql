-- 0087: WHOOP connect states started by clients that finish in the signed-in app (action "finish") are "bound":
-- the callback no longer stores tokens for them, and finish requires the same user as the one who started it.
alter table public.health_oauth_states add column if not exists bound boolean not null default false;
