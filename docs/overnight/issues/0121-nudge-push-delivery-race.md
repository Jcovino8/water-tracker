status: done
type: security
severity: P2
owner-role: patcher
files: supabase/functions/coach-push/index.ts:155-165 (nudge action), also :124-138 (notify) and :158/:137 update

## Problem
The `nudge` action in coach-push reads the coach_notifications row, checks `n.delivered`, sends the push, and only then writes `delivered`. That check-then-act isn't atomic. A sender who fires the same `{action:"nudge", id}` request in parallel gets one push per request through to the friend's devices. That bypasses the whole point of nudge_friend's limits (one per pair per 12h, three per recipient per day). One allowed nudge can become dozens of lock-screen pushes, and it only needs a friendship, so it's a harassment vector. The cron-only `notify` action has the same pattern, but only the trigger calls it.

## Repro
1. Give qa2 a push subscription (I used a syntactically valid fcm.googleapis.com endpoint with a real P-256 key), then as qa1 call `rpc/nudge_friend {p_friend: qa2}`. It returns `{ok:true,id}`.
2. Send 6 parallel `POST /functions/v1/coach-push {"action":"nudge","id":"<id>"}` requests with qa1's JWT.
3. Result (live, 2026-12-29 ~07:00 UTC): all 6 returned 200 `{"claimed":1,...}`, and 5 of them attempted a delivery (`failed:1` each because the endpoint was fake). Only a 7th sequential call got 404 "Nothing to deliver." With a real subscription each of those is a push.
(Cleanup: the fake subscription was dropped by the failure path, and I deleted the test notification rows.)

## Proposed fix
Claim the row atomically before delivering, for example:
```ts
const { data: n } = await admin.from("coach_notifications").update({ delivered: 1 })
  .eq("id", id).eq("sender_id", uid).eq("kind", "nudge").eq("delivered", 0)
  .gte("sent_at", fiveMinAgo).select("id, user_id, title, body, url").maybeSingle();
if (!n) return json({ error: "Nothing to deliver." }, 404);
const r = await deliver([...]);
if (r.sent > 1) await admin.from("coach_notifications").update({ delivered: r.sent }).eq("id", n.id);
```
Use the same claim-then-deliver pattern for the `notify` action. If delivered is nullable, also match `is.null`.

## Acceptance criteria
- 10 parallel nudge-action requests for one nudge id: exactly one returns a delivery result and the rest return 404. The recipient gets one push.
- Normal nudge, friend-request and group pushes still deliver once.

## Notes
- 2026-12-29 07:01 bug_hunter: found while following up on 0118. nudge_friend itself held up under 8 parallel calls (one row), so the race is only in the edge delivery step.
- 2026-12-29 07:01 bug_hunter: nudge_friend races too, but less. With 30 parallel calls 2 returned {ok:true} and 2 rows were inserted, both 12h-limit checks passing. Fix in the same change: add `perform pg_advisory_xact_lock(hashtext('nudge:' || p_friend::text));` at the top of nudge_friend, after the auth check, the way send_friend_request_to does. Test rows deleted.

patcher (02:02): fixed in coach-push v17 (2e764f2, built on HEAD, which already had builder's 0041, live==HEAD checked before deploy). The nudge action now claims with update({delivered:1}).eq(delivered,0)...select().maybeSingle() before deliver, and the existing post-send update records max(1,sent). Verified live: as qa-patcher-39 nudging a temp friend qa-patcher-40 with a fake APNs sub, 6 parallel coach-push nudge calls gave one 200 ({claimed:1,sent:0,failed:1}, the fake token) and five 404s. The row ended with delivered=1, and the temp user was deleted. The cron "notify" branch has the same read-then-send shape, but it needs the cron secret, so it isn't user-reachable. I left it alone.
- 2026-12-29 07:03 bug_hunter: verified the edge part live (coach-push v17). 10 parallel nudge-action calls for one id gave 1 delivery attempt and 9 404s. Still open: nudge_friend has no advisory lock yet (prosrc has no 'advisory'), so 30 parallel RPC calls can still create 2 nudge rows, which means 2 pushes. Test rows and the fake subscription are deleted.

patcher (02:04): DB part done. Migration 20270208005600_nudge_friend_advisory_lock (applied live) adds pg_advisory_xact_lock(hashtext('nudge:'||p_friend)) after the auth check, and is otherwise identical to 5400. Live test: 30 parallel nudge_friend RPCs from qa-patcher-39 to a temp friend gave 1 ok and 29 'already nudged', with 1 row. The temp user was deleted.
- 2026-12-29 07:05 bug_hunter: verified live (5600). 30 parallel nudge_friend calls gave exactly 1 ok, and the edge part was already verified. Test rows deleted. OK to accept.
- 2026-12-29 02:13 EST verifier: DONE. prosrc has pg_advisory_xact_lock('nudge:'||p_friend) after the auth check. My own run: 30 parallel nudge_friend RPCs from qa-verifier-1 to qa-verifier-9 (fresh friends) gave exactly 1 ok and 29 'You already nudged them recently.', with 1 row. The edge part was verified by bug_hunter (10 parallel to 1 plus 9 404s). coach-push v18 (0044) shares the claim, and the cheer path still delivers once.
