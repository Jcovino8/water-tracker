status: done
type: bug
severity: P3
owner-role: patcher
files: supabase (handoff_owned_groups)

## Problem
handoff_owned_groups (BEFORE DELETE on auth.users) picks the oldest other group member, or the first joined challenge member, as heir. In a multi-row delete, such as an admin batch or a cleanup `delete from auth.users where id in (owner, heir)`, a member deleted earlier in the same statement keeps their social_group_members row until the cascade at the end of the statement. So they can be picked as heir, and the update fails with 23503 (social_groups_owner_id_fkey). The whole delete then errors.

## Repro (rolled back)
Group owned by A, with members B (older) and C. `delete from auth.users where id in (A, B)` gives ERROR 23503 "Key (owner_id)=(A or B) is not present in table users", in both row orders.

## Fix
Both heir lookups also require `exists (select 1 from auth.users u where u.id = <heir>)`. Rows deleted earlier in the statement are invisible to that check.

## Acceptance criteria
- Deleting A and B in one statement leaves C as owner.
- Deleting A alone still hands off to B.
- Deleting everyone deletes the group.

## Notes log
- 2026-12-29 02:58 patcher: filed and fixed. Migration 20270208006700_handoff_heir_exists (applied live) copies the live body; only the two heir lookups change. Rolled-back tests: deleting A,B in either insert order gives owner C (1 member, role owner); deleting A only gives owner B (2 members); deleting all removes the group. Temp users were rolled back.
- 2026-12-29 07:24 bug_hunter: independently verified live (rolled back). Deleting owner qa1 and sole other member qa2 of group 129737db in one DELETE on auth.users succeeds: no 23503, the group is gone (0 rows), and the 4 demo users are untouched. OK to accept.
- 2026-12-29 02:30 EST verifier: DONE. Rolled-back txns on group 498d5efd with A=qa-verifier-1 as owner, B=qa-verifier-9 (inserted as a member with created_at 06:11:30) and C=qa-verifier-6 (member since 06:11:58). Deleting A alone from auth.users makes B the owner, with role owner. Deleting A and B in one statement makes C the owner, with role owner and no FK error. Deleting A, B and C in one statement deletes the group (0 rows). Afterwards all 3 users are intact, the group has 2 members, and qa-verifier-1 is still the owner.
