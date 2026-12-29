status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations/20270208000100_group_members_policy_recursion.sql

## Problem
RLS policy `social_group_members_select_visible_groups` subqueries `social_group_members` from inside its own policy, so any direct read of `social_groups` or `social_group_members` by an `authenticated` user errors with 42P17 "infinite recursion detected in policy". Today the app only uses SECURITY DEFINER RPCs so nothing user-visible breaks (it fails closed), but any future direct query, realtime subscription or owner UPDATE will throw.

## Repro
`begin; select set_config('request.jwt.claims','{"sub":"<member uuid>","role":"authenticated"}',true); set local role authenticated; select * from social_groups; rollback;` -> 42P17.

## Fix
Drop the recursive policy; replace with `social_group_members_select_own` (user_id = auth.uid()). Co-member visibility is still granted by the existing non-recursive "Members can view group memberships" policy (uses SECURITY DEFINER is_social_group_member). Net access unchanged.

## Acceptance criteria
- Member can select their groups and co-members directly; non-member sees 0 rows; no 42P17.

## Notes log
- 2026-12-29 00:20 patcher: migration applied. Verified as member 31e28ef2: 2/3 groups, 5 member rows (3 co-members), no 42P17; random uuid sees 0/0.
- 2026-12-29 00:00 verifier: DONE. Verified twice: appreview (owner) direct select social_groups=1, social_group_members=4 (co-members visible), no 42P17; non-member group 16717f81 -> 0/0; stranger uuid -> 0/0.
