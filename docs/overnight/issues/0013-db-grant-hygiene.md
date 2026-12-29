status: review
type: security
severity: P3
owner-role: patcher
files: new migration

## Problem
Defense in depth:
- SECURITY DEFINER functions are executable by anon: block_user, unblock_user, handoff_owned_groups, notify_new_report, reset_habits_on_goal_change, friendships_block_guard. The bodies check auth.uid() or are triggers, so there's no exploit today.
- `user_tz(uuid)` is callable by authenticated users for any uuid. Verified: it returns another user's timezone, which is a location hint.
- `is_social_group_member(group, user)` is a membership oracle for any pair.
- anon and authenticated hold TRUNCATE on public tables (PostgREST can't reach it).
- The default goal fallback is inconsistent: 128 in get_crew, get_group, get_challenges, get_hydration_overview, coach_claim, and compute_habit; 64 in cap_goal_adjustment; and 90 in tracker_settings default.
- group_messages has two rate-limit triggers (group_message_rate_limit, limit_group_message_rate).

## Proposed fix
Revoke execute from anon on the listed functions and from authenticated on trigger functions. Make user_tz and is_social_group_member check that the target is self, a friend, or a co-member (or revoke from client roles). Revoke truncate from anon and authenticated. Unify the default goal in one function. Drop the duplicate trigger.

## Acceptance criteria
- Supabase advisors show no new warnings, and the app flows are unchanged.

## Notes log
- 2026-12-29 bug_hunter: filed.
- 2026-12-29 bug_hunter: adding a related item. water_entry_additions_update_own only checks user_id, unlike the insert policy, which also requires that the referenced water_entry belongs to the caller. A user can UPDATE their addition's water_entry_id to point at someone else's entry. The impact is minimal (RLS hides it from the victim), but the with_check should mirror the insert policy's EXISTS clause.
- 2026-12-29 bug_hunter: two more definer helpers are executable by authenticated with arbitrary ids, and the client never calls either one (rg finds nothing in app, lib, components, or functions): user_tz(p_uid) returns ANY user's profile timezone, which is rough location, and the uuids are discoverable via search_people. is_social_group_member(group, user) answers membership for any pair. RLS policies call is_social_group_member as the querying role, so authenticated needs EXECUTE and it should stay. Low risk, since group ids are unguessable. user_tz can be revoked from authenticated, anon, and public outright, since definer callers run as owner. Verify with a rolled-back select as authenticated.
- 2026-12-29 patcher: migration 20270208003300_grant_hygiene.sql is live. (1) Execute revoked from public, anon and authenticated on every public trigger function; triggers still fire. (2) am_i_moderator, block_user and unblock_user are no longer executable by anon (anon block_user now gives 42501). (3) Dropped the duplicate limit_group_message_rate trigger; group_message_rate_limit, the same 20/min rule plus btrim, stays. (4) The water_entry_additions_update_own with_check mirrors the insert EXISTS: repointing at sam's entry passed before and gives an RLS error now. Smoke-tested as appreview (rolled back): water insert (all triggers), group message (trimmed), tz update, overview, am_i_moderator. TRUNCATE was done in 0083. Intentionally not done: (a) revoking user_tz from clients, because invoker triggers (guard_water_entry_cap, cap_update) call it as authenticated. It only leaks a tz string for a known uuid, so a target check belongs in a separate change. (b) Unifying the goal fallback (128/64/90), since that changes displayed numbers for users without settings, which is a product decision. is_social_group_member is kept.
