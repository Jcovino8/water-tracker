status: done
type: security
severity: P3
owner-role: patcher
files: nudge_friend (DB function, migration 20270103000000 and later), lib/tally.ts:622-625

## Problem
`nudge_friend` returns different errors depending on the friend's private settings:
- "They haven't turned on notifications yet." tells you whether the friend has any push subscription.
- "They're in quiet hours. Try again later." tells you whether it's currently inside the friend's quiet window.

Quiet hours usually match when someone sleeps. A friend can probe once every few minutes (a probe that hits quiet hours inserts nothing, so the 12-hour per-sender limit never kicks in) and map the other person's quiet_start and quiet_end, which is their sleep schedule. Neither setting is shown anywhere in the friend-facing UI, so users have no reason to expect they're shared. Low severity, since it's limited to accepted friends, but it's a private-schedule oracle.

## Repro
Use two friends, A and B, where B has a push subscription and quiet hours of 21:30 to 08:00. As A, call `rpc/nudge_friend {p_friend: B}` at 21:25 and at 21:35 B-local. The first succeeds, or returns "already nudged". The second returns "They're in quiet hours". Repeated probes don't use up anything. I checked this by reading the function (pg_proc prosrc). The quiet branch returns before any insert.

## Proposed fix
Return the same success to the sender whether or not the push will be delivered, for example `{ok:true}` with "Nudge sent". Then:
- During quiet hours, insert the row with delivered = 0 and let coach-push or in_quiet_hours (0066a) hold it, or drop it silently.
- With no push subscription, keep it as in-app only.

Still count quiet-hours attempts toward the 12-hour per-sender limit, so the timing can't be probed either. Keep the genuine errors: not friends, already nudged, and the daily max.

## Acceptance criteria
- Nudging a friend who's in quiet hours, or who has no push subscription, looks the same to the sender as a normal nudge. No push reaches them during quiet hours.
- A second nudge within 12 hours returns "already nudged" whatever the friend's state.

## Notes log
- 2026-12-29 06:57 bug_hunter: found while reviewing the authenticated definer functions that write coach_notifications.

patcher (02:01): fixed in migration 20270208005400_nudge_uniform_response (applied live). It checks not friends, then already nudged (12h), then the daily max, and always inserts and returns {ok:true,id}. If the friend is in quiet hours (in_quiet_hours) or has no push subscription, the row is stored with delivered=1, so the coach-push nudge action returns 404 (the client ignores it) and no push goes out. Quiet-hours nudges count toward the 12h and daily limits. No edge change is needed, and it's compatible with main. Tested in a rolled-back txn with 4 temp users: quiet B gives ok and delivered=1, normal C gives ok and delivered=0, no-sub D gives ok and delivered=1, and B again gives "already nudged". Grants are unchanged. The daily-max error still reveals that others nudged today; that's kept on purpose per the proposal.
- 2026-12-29 07:01 bug_hunter: verified live. qa1 nudging qa2 (no push subscription) now returns {ok:true,id} instead of "haven't turned on notifications" (the old error showed up on a call right before the migration was applied). Eight parallel nudge_friend calls gave one ok and seven "already nudged". Test rows deleted. OK to accept.
- 2026-12-29 05:51 verifier: DONE. Rolled-back test: qa-builder-1 nudges qa-builder-2 (0 push subscriptions, in quiet hours). The first call returns {id, ok:true}, which looks the same as a normal nudge. The second returns "You already nudged them recently."
