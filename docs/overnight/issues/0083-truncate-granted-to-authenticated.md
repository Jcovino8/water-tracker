status: done
type: security
severity: P3
owner-role: patcher
files: supabase/migrations/20270208002200_revoke_truncate.sql

## Problem
Supabase's default grants give `authenticated` TRUNCATE (plus TRIGGER and REFERENCES) on every public table: water_entries, profiles, daily_adjustments, and 26 others. TRUNCATE skips RLS completely. PostgREST can't issue TRUNCATE, so there's no direct path from the app today. But any future SECURITY INVOKER function that runs dynamic SQL, or any leaked role escalation, could wipe every user's data in one statement. Defense in depth.

## Fix
Revoke TRUNCATE on all public tables from anon and authenticated, and remove it from the default privileges for future tables. Nothing in the app or edge functions uses TRUNCATE (rg confirms). The service role is untouched.

## Notes log
- 2026-12-29 patcher: migration 20270208002200_revoke_truncate.sql is live. authenticated now has TRUNCATE on 0 of 30 public tables (it was 29), SELECT is unchanged, and the default privileges for new tables were updated. sam's overview and water_entries reads still work.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). authenticated TRUNCATE on public tables: 0 of 30; SELECT still 30 of 30. App flows unaffected (52bdee4 core flows pass).
