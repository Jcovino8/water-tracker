-- 0048: health-sync "Sync now" had no throttle, so one user looping could exhaust Fathom's shared WHOOP rate limit.
-- The edge function claims this column atomically and refuses a manual sync within 60 s of the last one.
alter table public.health_connections add column if not exists last_manual_sync_at timestamptz;
