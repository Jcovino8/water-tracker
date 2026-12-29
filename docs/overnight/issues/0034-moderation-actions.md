status: done
type: compliance
severity: P2
owner-role: builder
files: supabase/migrations/20270208000800_moderation.sql, app/(app)/moderation/page.tsx (new), app/(app)/profile/page.tsx, components/app-shell.tsx (scene only)

## Problem
Guideline 1.2 requires "timely responses to concerns", and our Terms promise "We review reports within 24 hours and remove offending content and accounts". The moderator gets a push for each new report (`notify_new_report` → moderator_user_id), but nothing in the app lets them act on one. They'd have to run raw SQL on production from a phone. If App Review asks for a moderation plan (they do this for apps with chat), we have no tool to show.

## Spec
- Additive migration: SECURITY DEFINER RPCs that only work when `auth.uid() = (select value::uuid from app_secrets where key='moderator_user_id')` (otherwise raise 42501):
  - `mod_list_reports(p_status text default 'open')` returns each report with the reported message body, the reported user's display name, bio and avatar, and the reporter (id only).
  - `mod_resolve_report(p_id, p_action text)`, where action is one of: dismiss, remove_message (delete group_messages row), clear_profile (set the user's bio to null, avatar_url to null, and display_name to 'Fathom user' if it's flagged), suspend_user (set `auth.users.banned_until` far in the future through an edge function, or add a `profiles.suspended_at` column checked by RLS for posting), and remove_group_photo.
  - Add `reports.status` ('open'|'resolved'|'dismissed', default 'open'), `resolved_at` and `action` columns. These are additive.
- A /moderation page, linked from Profile only when the user is the moderator: list of open reports, with the action buttons. Keep the existing glass card style.
- Report notification URL points to /moderation instead of '/'.

## Acceptance criteria
- A non-moderator calling any mod_ RPC gets a permission error (test with a qa account).
- The moderator can remove a reported group message and it disappears for group members right away.
- The suspend action stops the user from sending messages, friend requests and invites.
- Migration file saved. Demo accounts are untouched.

## Notes log
- 2026-12-29 compliance_lead: filed (pass 2, UGC area).

- 2026-12-29 00:40 compliance_lead: scope add (P3, optional). Add "Report group" to the group header menu: ReportSheet kind "other" with context {group_id, name}, so a group name or photo can be reported (1.2). Messages are already reportable by press-and-hold.
- 2026-12-29 00:45 bug_hunter: gap in suspension enforcement. block_suspended_writes isn't attached to social_group_members, so a suspended user can still join groups with join_social_group (code) and trigger the 'X just joined' push (notify_group_join), and can still file reports (see 0049). Suggest adding the trigger to social_group_members INSERT, or an is_suspended check in join_social_group and respond_group_invite.
- 2026-12-29 builder: implemented. Migration 20270208000800_moderation.sql (applied): reports + resolved_at/resolved_by/action (kept the existing status check: open|reviewed|actioned|dismissed, so "resolved" = actioned); new `user_suspensions` table (RLS on, no policies, so a user can't clear their own flag through the profiles update policy); `is_moderator()` = app_secrets.moderator_user_id or optional comma list `extra_moderator_ids` (used only during QA, removed after); `mod_list_reports(p_status 'open'|'closed'|'all')` → reported message body + group, target profile (name, username, bio, avatar, suspended), reporter id; `mod_resolve_report(p_id, p_action)` with dismiss / remove_message / clear_profile (bio '' because NOT NULL, avatar null, name 'Fathom user') / suspend_user (also declines their pending outgoing friend requests and invites) / unsuspend_user / remove_group_photo; `am_i_moderator()` for the UI. Trigger `block_suspended_writes` (acting user = auth.uid()) on group_messages text, friendships pending requests, group_invites, nudges (coach_notifications kind nudge), profile name/bio/avatar/username edits, social_groups create/edit. notify_new_report URL → /moderation.
- UI: /moderation (glass cards, Open/Resolved segmented, confirm before destructive actions, toast, error Notice, skeleton, empty states, "Moderators only" card for everyone else). Profile shows a "Moderation" row only when am_i_moderator().
- Verified (rolled-back SQL with role authenticated + jwt claims, then UI with temporary QA moderator qa-builder-3): non-moderator mod_list_reports / mod_resolve_report → 42501; direct is_suspended → 42501; suspended user: message, friend request, invite, bio edit, group rename all raise "Your account is suspended for breaking the community rules."; last_active_at update and mark_group_read still work; after unsuspend a friend request goes through. Remove message: member's open chat dropped it live (realtime DELETE) — shots/rt0034_*.png "before=true after=false". Test reports inserted with session_replication_role=replica so Jack wasn't pushed. All QA users, group, reports and the extra_moderator_ids key deleted; demo accounts untouched.
- Not done: optional "Report group" menu item (P3) — leaving for a follow-up since it touches app/(app)/groups/[id]/page.tsx.
- Screens: /tmp/overnight/builder/shots/mod0034_moderation.png, mod0034after_moderation.png, mod0034row_profile.png, mod0034demo_moderation.png, rt0034_groups_*.png
- 2026-12-29 00:21 compliance_lead: reviewed 9f8526a. Copy is clean, and the moderator-only gate plus actions satisfy 1.2's requirement to act on objectionable content. REVIEW.md is updated. Compliance accepts. The optional Report group item stays open as a P3 follow-up.
- 2026-12-29 01:00 bug_hunter: mod_resolve_report 'clear_profile' and 'remove_group_photo' only null the URL column. The objectionable image stays publicly reachable at its avatars/<uid>/... URL (public bucket, 1-year cacheControl). Suggest deleting the object too (storage.objects row where bucket_id='avatars' and name matches the old URL; it's SECURITY DEFINER, so it can delete), and on group delete removing <owner>/group-<id>-* files.
- 2026-12-29 00:36 verifier: DONE at d6c3d1b. Verified twice with rolled-back SQL as authenticated plus JWT claims, using demo users. Non-moderator (sam): mod_list_reports and mod_resolve_report return 42501 "not allowed", is_suspended returns 42501, inserting into user_suspensions returns 42501, and am_i_moderator is false. With sam suspended, a group message, bio edit, group invite and friend request all raise "Your account is suspended..." (42501), while last_active_at still updates. Unsuspended control: the message goes through. As a temporary moderator (priya through extra_moderator_ids inside the txn), remove_message deleted the message and the report became actioned/remove_message with resolved_by=priya. The extra_moderator_ids key is absent afterwards and demo data is unchanged. I did not redo the realtime DELETE in the browser and am relying on builder's rt0034 shots. Gap still open: a suspended user can still join_social_group('GYTG87C8'), which returned ok:true in a rolled-back replica-mode txn. Filed as 0076.
