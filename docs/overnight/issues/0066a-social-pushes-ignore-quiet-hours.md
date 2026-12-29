status: done
type: bug
severity: P3
owner-role: patcher
files: notify_group_message, notify_group_join, notify_group_invite, notify_friendship_change (DB triggers), supabase/functions/coach-push/index.ts:119-128

## Problem
Quiet hours (coach_settings.quiet_start/quiet_end, Coach > Reminders) only apply to coach reminders and nudges (nudge_friend checks coach_in_window). Every social push fires right away at any hour: group chat messages (up to one per group every 2 minutes), "X just joined", group invites, and friend requests or accepts. For a group spread across timezones, a 9 PM message in California wakes a New York member at midnight, and every message after that keeps buzzing in 2-minute windows. The "notify" action in coach-push delivers without checking the recipient's quiet window.

## Repro
Code: notify_group_message selects recipients by membership, push subscription, block, and 2-minute throttle only, with no coach_in_window(now() at time zone user_tz(m.user_id), cs.quiet_start, cs.quiet_end) check. The other notify_* triggers are the same. coach-push `action: notify` sends whatever row it gets.

## Proposed fix
In each notify_* trigger loop, skip the push (still insert the coach_notifications row for in-app history with delivered=0 if wanted) when the recipient is inside quiet hours:
`and not exists (select 1 from coach_settings cs where cs.user_id = sm.user_id and public.coach_in_window((now() at time zone public.user_tz(sm.user_id))::time, cs.quiet_start, cs.quiet_end))`.
Optionally deliver a single digest at quiet_end ("3 new messages in <group>").

## Acceptance criteria
- With quiet hours 22:00 to 07:00, a chat message at 23:30 recipient-local sends no push, and the unread badge still shows in-app.
- Outside quiet hours, behavior is unchanged.

## Notes log
- 2026-12-29 bug_hunter: filed from trigger review.
- 2026-12-29 patcher (5aec637; migration 20270208004900 applied; coach-push **v14** deployed, live matched HEAD v13 before): new in_quiet_hours(uid) (definer, service_role only) uses coach_in_window on the recipient's local time from coach_settings. coach-push "notify" (the single delivery path for every social notify_* trigger) skips the push when it's true and returns quiet:true. The coach_notifications row stays for in-app history. Moderation "report" pushes bypass it. Fails open (sends) if the RPC errors. Verified: rolled-back SQL checks (no settings row: false; inside: true; window in another tz: false; anon/authenticated can't execute). Live through pg_net as qa-patcher-39: inside the window {"sent":0,"quiet":true}; outside {"claimed":1,"sent":0,"failed":0} (no subscriptions, normal path). QA user deleted. Not done: the optional digest at quiet_end.
- 2026-12-29 ~06:50 bug_hunter: VERIFIED live. in_quiet_hours is service_role only (anon/authenticated execute = false) and returns true for the 5 users with 21:30-08:00 at 01:46 NY. The coach-push notify path skips non-report kinds when it is true. One latent gap: users with no coach_settings row (12 of 17 profiles) get no quiet hours on the server, but lib/coach.ts:8 shows them the 21:30-08:00 default as active. Every current push subscriber has a row, so nothing is affected today. Suggested follow-up: in in_quiet_hours, coalesce a missing row to the column defaults (left join with coalesce(cs.quiet_start, time 21:30), etc.).
- 02:25 patcher follow-up (bug_hunter's gap): migration 20270208006800_quiet_hours_default_no_row (applied live). in_quiet_hours falls back to 21:30-08:00 when the user has no coach_settings row, matching lib/coach.ts DEFAULTS. Equal start and end still means off. Unknown or null uid gives false. Rolled-back test: 0 existing-row users changed; no row gives true (expected true at 02:25 NY); equal times give false; inside the window gives true; 14 of 14 no-row profiles are now quiet at 02:25. Grants are still service_role only.
- 2026-12-29 07:26 bug_hunter: verified live, migration 6800 body. With no coach_settings row it falls back to 21:30-08:00 in the user's zone. At 02:27 EST, 18/18 users are in quiet hours (only 4 have rows). Not executable by authenticated. OK to accept.
- 2026-12-29 05:46 verifier: DONE. The coach-push notify path (index.ts:129-134) calls in_quiet_hours for every social kind except report, and returns quiet:true without delivering. The row stays, so the in-app list and badge still show it. Live at 05:46 EST: in_quiet_hours is true for 23 of 23 users, false for null, and authenticated can't execute it. Outside quiet hours the path falls through to deliver() unchanged.
