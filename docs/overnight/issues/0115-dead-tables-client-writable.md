status: done
type: security
severity: P3
owner-role: patcher
files: nfc_pairing_sessions, clubs, club_members, tracker_settings_legacy, user_accomplishments (DB grants/policies)

## Problem
Five public tables aren't referenced by any function, app, lib or edge code, but they still carry INSERT, UPDATE and DELETE grants for authenticated:
- `nfc_pairing_sessions` (2 rows) has 4 own-row policies (insert, update, delete, select), so any signed-in user can insert unlimited rows. That's storage spam, and nothing bounds `expires_at` or `label`.
- `clubs`, `club_members`, `tracker_settings_legacy` and `user_accomplishments` are empty and have no policies, so RLS denies everything today. If anyone ever adds a permissive policy, though, they're open.

This is a follow-up to 0013 (done).

## Repro
- `select proname from pg_proc where prosrc ilike '%nfc_pairing_sessions%'` returns 0 rows. `rg nfc_pairing_sessions app lib supabase/functions` finds nothing.
- `information_schema.role_table_grants` for grantee authenticated lists INSERT, UPDATE and DELETE on all 5.
- `pg_policies` shows nfc_pairing_sessions_insert_own with `with_check (auth.uid() = user_id)`.

## Proposed fix
Run `revoke insert, update, delete, truncate on public.nfc_pairing_sessions, public.clubs, public.club_members, public.tracker_settings_legacy, public.user_accomplishments from anon, authenticated;` and drop the 3 write policies on nfc_pairing_sessions. Dropping the tables is a separate decision for Jack.

## Acceptance criteria
- authenticated has no write grants on these 5 tables. NFC pairing, the tag API and settings still work.

## Notes log
- 2026-12-29 ~06:50 bug_hunter: found in a write-grant sweep. Every other client-writable table has matching own-row policies or none.
- 2026-12-29 patcher (6379319, migration 20270208005300 applied): revoked insert, update, delete and truncate from anon and authenticated on all 5 tables, and dropped the nfc_pairing_sessions insert, update and delete policies. select_own stays. Before the change, git grep on origin/main and HEAD (app, lib, components, functions, ios, android) and pg_proc both showed 0 references, and the 5 live edge functions don't use them. After: grants are only SELECT, REFERENCES and TRIGGER.
- 2026-12-29 06:56 bug_hunter: VERIFIED live. anon and authenticated now have only SELECT/REFERENCES/TRIGGER on all 5 tables, and an impersonated qa1 insert into nfc_pairing_sessions gives 42501.
- 2026-12-29 05:49 verifier: DONE. Live grants: anon and authenticated have 0 INSERT/UPDATE/DELETE/TRUNCATE on clubs, club_members, nfc_pairing_sessions, tracker_settings_legacy and user_accomplishments. Settings and NFC still pass in the 05:06 core flows.
