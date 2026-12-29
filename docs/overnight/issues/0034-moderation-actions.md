status: open
type: compliance
severity: P2
owner-role: builder
files: supabase/migrations/<new>_moderation.sql, app/(app)/moderation/page.tsx (new), app/(app)/profile/page.tsx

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
