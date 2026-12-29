status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations (water_entries.user_id)

## Problem
water_entries.user_id is nullable (FK to auth.users ON DELETE CASCADE, but no NOT NULL). There's already one orphan in prod: entry 2570279c-6956-434d-a2ec-6103f095fd61 (25 oz, source nfc, 2026-08-14, user_id null). It's probably from an early service-role NFC tap path. It belongs to nobody and can't be removed by account deletion's cascade. Any service-role insert bug (api/nfc, health-sync, coach_edit_log) can silently create more. group_messages.user_id is also nullable. That may be intentional for system messages, so worth confirming.

## Repro
```sql
select id, user_id, source, created_at from water_entries where user_id is null;  -- 1 row
select attnotnull from pg_attribute where attrelid='public.water_entries'::regclass and attname='user_id';  -- false
```

## Proposed fix
Additive migration: `delete from water_entries where user_id is null;` (one orphan row, owned by no user), then `alter table water_entries alter column user_id set not null;`. Do the same for group_messages if no code path inserts null authors (rg shows none, but double-check the system-message paths).

## Acceptance criteria
- No water_entries rows have a null user_id, and the column is NOT NULL.

## Notes log
- 2026-12-29 bug_hunter: found through an orphan-row audit. All other user-owned tables have NOT NULL user columns with cascade FKs. Groups, challenges, and members have no orphans.
- 2026-12-29 patcher: fixed. Migration 20270208004300_water_entries_user_id_not_null.sql (live) deletes the single orphan 2570279c (it had no additions) and sets user_id NOT NULL. I checked every insert path first: the RLS policy, log_nfc_tap (tag.user_id), coach_edit_log (uid), demo_topup (u.id), demo_restore (snapshot rows with user_id); edge functions don't insert entries. After: attnotnull=true, 0 null rows, appreview still has 116 rows. group_messages.user_id is left nullable on purpose, since notify_group_message handles null authors and system messages carry a user_id.
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted). water_entries.user_id is_nullable=NO and 0 null rows.
