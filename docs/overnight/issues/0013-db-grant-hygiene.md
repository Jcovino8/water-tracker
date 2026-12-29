status: done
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
- 2026-12-29 bug_hunter: VERIFIED live. Anon gets 42501 on block_user and am_i_moderator. Only get_vapid_public_key, goal_on (invoker, RLS-gated), has_objectionable, is_username_available, is_valid_tz and mask_objectionable are still anon-executable, all harmless. Clients call am_i_moderator only inside the signed-in (app) routes, so nothing breaks.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). anon execute: block_user, am_i_moderator and unblock_user all false. Public trigger functions executable by authenticated/anon: 0. The limit_group_message_rate trigger is gone. Advisors (security): 14 INFO rls_enabled_no_policy (definer-only tables), WARN pg_net in public, 2 anon definer (get_vapid_public_key, is_username_available, both intentional), 55 authenticated definer (all app RPCs), and leaked-password protection off (an Auth setting, Needs Jack). P3 observation: user_tz(uuid) is an authenticated-callable definer helper, so any user can read anyone's timezone by uid. Low risk.
- 2026-12-29 ~06:50 bug_hunter: more hygiene. nfc_pairing_sessions is dead: no function, app, lib or edge code references it, and it has 2 rows. It still has 4 own-row policies with full INSERT/UPDATE/DELETE grants, so a signed-in user can insert unlimited rows (storage spam, with nothing bounding expires_at or the label). clubs, club_members, tracker_settings_legacy and user_accomplishments are also unreferenced and empty, with full write grants to authenticated. They have no policies, so RLS denies, which makes them harmless but noise. Suggest revoking insert/update/delete from anon and authenticated on all 5 (or dropping them once Jack agrees), and dropping the nfc_pairing_sessions policies. Check first that the 2 existing pairing rows aren't needed.
