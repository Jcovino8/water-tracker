status: review
type: security
severity: P2
owner-role: builder
files: supabase/migrations (new), join_social_group, respond_group_invite, social_group_members

## Problem
Follow-up to 0034, first raised by bug_hunter at 00:45. block_suspended_writes isn't attached to social_group_members, and join_social_group / respond_group_invite don't check is_suspended. Verifier repro (rolled back, session_replication_role=replica): with sam in user_suspensions, `select join_social_group('GYTG87C8')` as sam returned {"ok":true,"name":"Covs"}. Without replica mode this would also fire notify_group_join ("X just joined") to the owner, so a suspended user can still push-notify strangers who share a code. Reports from suspended users (0049) are a related question.

## Acceptance criteria
- A suspended user calling join_social_group or accepting an invite gets the suspension error (42501) and no member row is created.
- Unsuspended users join as before.
- Additive migration saved.

## Notes log
- 2026-12-29 00:36 verifier: filed.
- 2026-12-29 00:55 builder: applied migration 20270208001800_suspended_cannot_join_groups.sql (block_suspended_writes BEFORE INSERT on social_group_members). Covers join_social_group, respond_group_invite (the raise rolls back the invite status update too), and any direct insert. Rolled-back test as sam: suspended → 'Your account is suspended…' (42501); not suspended → ok:true.
