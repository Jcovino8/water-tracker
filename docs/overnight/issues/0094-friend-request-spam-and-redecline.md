status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations (send_friend_request, send_friend_request_to), lib/tally.ts:384

## Problem
1. No rate limit by username. send_friend_request(p_username) is executable by authenticated users and has none of the 30-per-hour cap that send_friend_request_to has. A script can work through usernames from search_people and send a request to every user, and each target with a device gets a "<name> wants to be friends on Fathom" push (notify_friendship_change). The client still exports it (lib/tally.ts:384 sendFriendRequest), though the UI uses the _to variant.
2. A decline doesn't stick. respond_friend_request(false) sets status='declined'. Both send functions then take the `else` branch and flip the row back to pending with the same requester, which fires notify_friendship_change again (its 24h per-sender dedupe allows one push a day). So someone who's been declined can re-request every day indefinitely. Block is the only way out, and nothing tells the user that.
3. Race on mutual requests. friendships_unique_pair is directional (requester_id, addressee_id). If A and B send to each other at the same moment, both transactions see no row and both insert, so A→B and B→A are both pending. Accepting one leaves the other stuck in the requests list ("Request already sent" / incoming) until it's declined.

## Repro
- (1) and (2) come from the live function bodies (`select prosrc from pg_proc where proname in ('send_friend_request','send_friend_request_to','respond_friend_request')`). Not run against real users.
- (3) needs two concurrent sessions. It follows from the directional unique index plus check-then-insert with no lock.

## Proposed fix
- Make send_friend_request(text) a thin wrapper: resolve the username, then `return send_friend_request_to(target)`. One code path with one rate limit. Or revoke it from authenticated and remove the client export.
- In send_friend_request_to, when existing.status = 'declined' and existing.requester_id = uid and existing.updated_at > now() - interval '30 days', return ok:true, status:'pending' without updating, so the requester sees no difference and no push goes out. Allow it when the person who declined sends the request instead.
- Add `perform pg_advisory_xact_lock(hashtext('friend:' || least(uid,p_user)::text || greatest(uid,p_user)::text))` before the existence check, and add a unique index on `(least(requester_id,addressee_id), greatest(requester_id,addressee_id))`. Check there are no existing duplicate pairs first.

## Acceptance criteria
- A 31st request in an hour fails through either RPC.
- After B declines A, A's re-request returns pending but B gets no new row state, request or push for 30 days.
- Concurrent A→B and B→A produce one row (accepted, or a single pending).

## Notes log
- 2026-12-29 bug_hunter: found while reading friendship RPC bodies.
- 2026-12-29 bug_hunter: there are 0 reverse-duplicate pairs live today, so the least/greatest unique index can be created safely.
- 2026-12-29 patcher: migration 20270208003500_friend_request_hardening.sql is live, with bodies from live. (1) send_friend_request(text) resolves the username, then returns send_friend_request_to(target): one path and one limit. The limit now also counts rows the sender re-requested (updated_at) within the hour. (2) A declined row where the sender is the requester and was updated < 30 days ago returns ok/pending with no update and so no push. When the person who declined sends, the row flips as before. (3) There's a pair advisory lock plus the unique index friendships_unique_unordered_pair on (least, greatest). Rolled-back proofs: sam re-request after priya declined gives pending, the row stays declined, and updated_at is unchanged. priya then sends and the row is sam's->pending under her requester id. A reverse-duplicate insert gives 23505. With 31 temp users (in the txn) via the username RPC, 30 are pending and the 31st is 'Slow down a little.' Caveat: block_user marks declined with the blocker as requester (if they were), so a blocker who unblocks within 30 days can't re-request, only the other side can.
- 2026-12-29 bug_hunter: VERIFIED live (rolled back, qa1 and qa2). After qa2 declines, qa1's re-send returns ok/pending but the row stays declined. qa2 can still send to qa1, which gives a single row, pending with qa2 as requester. The by-username path now goes through the same code.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). A=qa-verifier-1, B=qa-verifier-6. A->B gives pending. B declines, so the row is declined. A re-requests and gets {ok,pending}, but the row stays declined with updated_at unchanged (no push). B (the decliner) sending to A flips it to 1 row, pending. friendships_unique_unordered_pair is on (least, greatest). send_friend_request(text) only resolves the username and calls send_friend_request_to, which has the >= 30 per-hour check. I didn't drive 31 live requests (not enough real target accounts); verified by source.
