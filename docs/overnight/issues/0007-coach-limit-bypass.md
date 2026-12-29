status: done
type: security
severity: P2
owner-role: patcher
files: supabase/functions/coach-chat/index.ts:242-243, coach_messages RLS (coach_messages_delete_own), lib/tally.ts:548

## Problem
The coach daily limit (DAILY_LIMIT=40) counts `coach_messages` rows with role=user in the last 24h. Three gaps let a user run up unbounded LLM spend:
1. Users can DELETE their own coach_messages (RLS policy coach_messages_delete_own plus the DELETE grant, also exposed via the "clear chat" in lib/tally.ts:548). Clearing history resets the counter to 0.
2. It's count-then-insert: the user row is written after the LLM call, so N parallel requests all see the same count and all pass.
3. "Busy" or error replies aren't counted, and each request can make up to 6 LLM rounds with retries.

## Repro
1. Send 40 coach messages, and the next one returns 429.
2. `curl -X DELETE "$SB/rest/v1/coach_messages?user_id=eq.<me>" -H "Authorization: Bearer $T"` (or tap Clear chat).
3. The next message succeeds. Alternatively, fire 20 requests concurrently with Promise.all at count 39, and all of them pass.

## Proposed fix
Add a `coach_usage(user_id, day, count)` table with no client grants, and an RPC/edge-side atomic `insert ... on conflict do update set count=count+1 returning count` *before* the LLM call. Reject when it exceeds the limit. Count every request regardless of outcome. Clearing chat must not touch usage.

## Acceptance criteria
- Deleting history doesn't reset the limit.
- With 50 concurrent requests, at most 40 reach the LLM.

## Notes log
- 2026-12-29 bug_hunter: verified the policy and grant via pg_policies. I didn't burn LLM calls to prove it end to end.
- 2026-12-29 patcher: migration 20270208001100_coach_usage.sql adds public.coach_usage (user_id, day UTC, count; RLS on, no client grants, cascades on user delete) and coach_usage_bump(uuid). The bump is an atomic upsert that returns the count and is executable by service_role only. coach-chat (deployed v21, verify_jwt:false) bumps before any LLM work and returns 429 once the count is over 40. Every request counts regardless of outcome. If the RPC errors, it falls back to the old history count. Verified on qa-patcher-12 with the count preset to 39: 6 concurrent requests gave 200 x1 and 429 x5. DELETE on coach_messages returned 204, and the next request still got 429. A direct REST select on coach_usage and an RPC call to coach_usage_bump both return 42501 for the user. QA user deleted. Note: the client's automatic retry after "busy" uses one extra unit.
- 2026-12-29 00:53 verifier: DONE (coach-chat v22). On qa-verifier-1 with coach_usage.count preset to 39: 6 parallel requests gave 200 x1 and 429 x5, and 12 parallel requests gave 200 x1 and 429 x11. In both runs, a DELETE on coach_messages (204) followed by a new message still returned 429 'You've hit today's coach limit. Back tomorrow.' anon and authenticated have no table grants on coach_usage and no execute on coach_usage_bump. The count was reset to 0 afterwards.
