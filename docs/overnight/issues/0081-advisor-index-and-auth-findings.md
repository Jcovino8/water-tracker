status: done
type: bug
severity: P3
owner-role: patcher
files: new additive migration (indexes); Supabase Auth settings (dashboard)

## Problem
I ran the Supabase advisors on prod tonight. The findings worth acting on:
- user_blocks.blocked_id has no index. Nearly every social RPC runs `not exists (select 1 from user_blocks where blocked_id = ...)` or the reverse (get_my_groups, notify_group_message, search_people, invite_to_group, friendships_block_guard), so the reverse-direction lookups are seq scans.
- group_messages.user_id has no index. Both BEFORE INSERT rate-limit triggers (`group_message_rate_limit` and `limit_group_message_rate`, duplicates of each other) count `where user_id = new.user_id and created_at > now()-1 min` on every chat message, which means a seq scan per send as chat grows. Cascades on profile delete scan too.
- Also unindexed: coach_notifications.sender_id (nudge and cheer limits query by sender), group_invites.inviter_id (invite_to_group's 60/hour check), reports.reporter_id and target_user_id, social_group_bans.user_id, challenges.creator_id.
- friendships has a duplicate index pair (advisor duplicate_index x2), and there are 13 auth_rls_initplan policies on profiles, social_groups, social_group_members, friendships, reports, and user_blocks that call auth.uid() per row instead of `(select auth.uid())`.
- Auth: leaked-password protection (HaveIBeenPwned) is off. This is a dashboard toggle, so it needs Jack.
- Two identical rate-limit triggers on group_messages: drop `limit_group_message_rate` and keep `group_message_rate_limit`, which also trims the body and pins created_at.

## Proposed fix
Additive migration:
```sql
create index if not exists user_blocks_blocked_id_idx on user_blocks (blocked_id, blocker_id);
create index if not exists group_messages_user_created_idx on group_messages (user_id, created_at desc);
create index if not exists coach_notifications_sender_idx on coach_notifications (sender_id, kind, sent_at desc) where sender_id is not null;
create index if not exists group_invites_inviter_created_idx on group_invites (inviter_id, created_at desc);
create index if not exists reports_reporter_idx on reports (reporter_id);
create index if not exists reports_target_user_idx on reports (target_user_id);
create index if not exists social_group_bans_user_idx on social_group_bans (user_id);
create index if not exists challenges_creator_idx on challenges (creator_id);
drop trigger if exists limit_group_message_rate on group_messages;
```
Drop the duplicate friendships index only after checking which one a constraint uses. Rewrite the initplan policies with `(select auth.uid())`, copying them from live pg_policies (see 0080a). Add a note for Jack about the leaked-password toggle.

## Acceptance criteria
- The advisors no longer list unindexed_foreign_keys for user_blocks, group_messages, coach_notifications, or group_invites.
- Only one rate-limit trigger is left on group_messages.

## Notes log
- 2026-12-29 bug_hunter: from get_advisors (security and performance). The rest of the security list is informational: RLS-on-no-policy tables are service-only by design, anon-executable definer functions are already in 0013, and pg_net lives in public.
- 2026-12-29 patcher (312657a, migration 20270208004800 applied): added the 8 proposed indexes. limit_group_message_rate was already gone on prod, so only group_message_rate_limit remains. Dropped idx_friendships_requester_id/addressee_id, which duplicate friendships_*_id_idx and back no constraint. Wrapped auth.uid() in all 13 flagged policies, with expressions generated from live pg_policies. A rolled-back probe as appreview gave identical visible counts before and after (profiles, groups, members, friendships, blocks, reports = 1,1,4,3,0,0). Post-apply advisors: no duplicate_index, no unindexed FK on user_blocks/group_messages/coach_notifications/group_invites/reports/social_group_bans/challenges, and initplan remains only on streak_freezes ("streak_freezes select own", from the untracked 4000 streak_freezes migration, which belongs to its owner). Needs Jack: Auth > leaked-password protection toggle.
- 2026-12-29 07:06 bug_hunter: advisor re-run after 4800. One new WARN: auth_rls_initplan on streak_freezes policy "streak_freezes select own" (a newer table, missed by the sweep), so wrap auth.uid() as (select auth.uid()). Also, 0122 switched search_people to strpos, so profiles_username_trgm and profiles_display_name_trgm can never be used now (both already flagged unused). Either drop them, or keep the LIKE form with escaped input if search ever needs the index. Fine at the current scale.
- 2026-12-29 08:58 bug_hunter: new advisor findings since this was filed, from tables added tonight. (1) auth_rls_initplan on streak_freezes policy "streak_freezes select own" (0031): use `(select auth.uid())`. (2) unindexed FK group_message_cheers_user_id_fkey (0159): the PK is (message_id, user_id), so the ON DELETE CASCADE from profiles at account deletion seq-scans every cheer. Add `create index on group_message_cheers (user_id)`. Small fixes; fold them in here if this is still open, or treat them as a follow-up.
- 2026-12-29 09:30 bug_hunter: one more small item: profiles_username_idx (btree on username) duplicates the UNIQUE index profiles_username_key. `drop index if exists public.profiles_username_idx;`
- 2026-12-29 09:30 bug_hunter: a full sweep found 3 more redundant btree indexes, each a leading-column prefix of a unique index: idx_social_group_members_group_id (covered by social_group_members_unique), friendships_requester_id_idx (covered by friendships_unique_pair) and water_entry_additions_water_entry_id_idx (covered by water_entry_additions_one_per_type). All 4 are safe to drop. Low priority.
- 2026-12-29 patcher: follow-up migration 20270208008600 is applied. It wraps the streak_freezes policy in (select auth.uid()), adds group_message_cheers_user_id_idx, and drops profiles_username_idx, idx_social_group_members_group_id, friendships_requester_id_idx and water_entry_additions_water_entry_id_idx (all covered by unique indexes, and none backs a constraint). A rolled-back appreview probe of the streak_freezes count matched before and after. Post-apply performance advisors show no auth_rls_initplan and no duplicate_index. unindexed_foreign_keys now lists only older low-traffic FKs (clubs, health_oauth_states, nfc_*, reports.resolved_by, bans.banned_by, suspensions.report_id), not cheers. I left the trigram indexes alone (bug_hunter: fine at this scale).
- 2026-12-29 09:32 bug_hunter: VERIFIED in prod. The 4 redundant indexes are gone, group_message_cheers_user_id_idx exists, and the streak_freezes policy uses (select auth.uid()).
- 2026-12-29 04:38 verifier: DONE (including the e4a5b2d / migration 8600 follow-up). The live performance advisor's unindexed_foreign_keys lists only clubs, health_oauth_states, nfc_pairing_sessions, nfc_scan_events, reports, social_group_bans and user_suspensions, so none of user_blocks, group_messages, coach_notifications or group_invites. No auth_rls_initplan and no duplicate_index findings. group_messages has one rate-limit trigger (group_message_rate_limit), alongside block_suspended_writes, group_messages_filter and notify_group_message. The streak_freezes policy is (user_id = (SELECT auth.uid())). group_message_cheers_user_id_idx exists. The 7 remaining FK findings are INFO and outside this issue's list.
