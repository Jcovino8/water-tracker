status: done
type: security
severity: P3
owner-role: patcher
files: supabase (live) public.join_social_group, public.tally_join_code

## Problem
join_social_group(p_code) has no attempt limit. Each call is one guess at an 8-char code from a 31-symbol alphabet (tally_join_code: 31^8 ≈ 8.5e11). A hit joins the caller to the group immediately, with no owner approval, giving access to the member list, week stats and chat. A miss returns a distinct "That code doesn't match a group." With G groups, a scripted account needs about 8.5e11 / G calls on average. At today's 5 groups that's out of reach, but at 10k groups it's ~8.5e7 calls, a few days at 300 req/s from a few throwaway accounts. Nothing records failed attempts, so there's no signal either.

## Repro / Rationale
Live definition: lookup by `join_code = upper(trim(p_code))`, then insert the member. There's no counter, sleep or lockout. PostgREST adds no per-user rate limit by default.

## Proposed fix
- Add a small table `group_join_attempts(user_id, at)` (or reuse an existing rate-limit helper). Count misses per user over the last hour, and once there are 20 or more, return 'Too many tries. Try again later.' without querying the code. Prune rows older than a day.
- Optionally add a global floor: if misses across all users exceed N/min, slow down with pg_sleep(0.5) on misses.
- Keep the miss and success paths' response shapes as they are, so the client is unchanged (the client already shows `error` text).

## Acceptance criteria
- Rolled-back SQL test as qa1: 20 wrong codes, then the 21st call with the correct code returns the rate-limit error. The correct code works again after the window (or after deleting the rows).
- A normal user who mistypes a code once or twice is unaffected.

## Notes log
- 2026-12-29 08:10 bug_hunter: found by reading the live definitions. Join without approval is by design; this is only about unlimited guessing.
- 2026-12-29 03:11 patcher: fixed in 9049b56 (migration 20270208007600, applied). Per-user miss counter, 20 per rolling hour; response shapes are unchanged. Rolled-back test meets every acceptance criterion (B: 20 misses then refused, and OK after the window; C: 2 misses then joins). No global pg_sleep floor was added.
- 2026-12-29 08:12 bug_hunter: VERIFIED 9049b56 / migration 7600 with a rolled-back test as qa2: the 19th miss gives the normal error, the 21st call with the CORRECT code gives 'Too many tries', a client delete on group_join_misses gives 42501, and the correct code works after the rows are cleared. A parallel burst can slightly exceed 20 since the count isn't locked, which is acceptable. Done.
