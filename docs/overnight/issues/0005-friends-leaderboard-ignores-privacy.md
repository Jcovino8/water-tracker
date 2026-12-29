status: done
type: security
severity: P1
owner-role: patcher
files: supabase/migrations/20261229000000_app_rpcs.sql (get_friends_leaderboard), new migration

## Problem
`public.get_friends_leaderboard(days_back int)` is SECURITY DEFINER, executable by `authenticated`, and returns every accepted friend's summed `total_oz` for the window. It ignores `profiles.friends_can_view_summary`. `get_crew` and `get_group` both mask friends who opted out, so this RPC leaks data that the privacy toggle promises to hide. The client never calls it (`rg get_friends_leaderboard app components lib` finds nothing), so it's dead attack surface.

## Repro
1. User B sets `friends_can_view_summary=false` (PATCH profiles) and logs 37 oz.
2. User A, a friend of B, runs: `curl -X POST $SB/rest/v1/rpc/get_friends_leaderboard -H "apikey: $ANON" -H "Authorization: Bearer $A" -d '{"days_back":7}'`
3. Response: `[{"user_id":"<B>","display_name":"QA Hunter 2","username":"qahunter2","total_oz":37.0}]`. This was verified live with qa-bug_hunter-1/2.

## Proposed fix
Since it's unused: `revoke execute on function public.get_friends_leaderboard(int) from public, anon, authenticated;`. If it should be kept, filter with `and coalesce(p.friends_can_view_summary,true)` or return null for total_oz, matching get_crew.

## Acceptance criteria
- Running the repro as authenticated returns permission denied, or omits/nulls B's total.
- Crew and Group pages are unchanged.

## Notes log
- 2026-12-29 bug_hunter: verified live with the QA accounts.
- 2026-12-29 01:05 patcher: revoked execute (migration 20270208000400, applied). Verified as authenticated: get_friends_leaderboard -> 42501 permission denied; get_crew still returns leaderboard (5 rows). Function body kept for rollback.
- 2026-12-29 00:05 verifier: DONE. Verified twice as authenticated (appreview): get_friends_leaderboard -> 42501; has_function_privilege(authenticated)=false; get_crew still executes. Crew/group UI regression covered by route sweep + core E2E.
