status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/functions/health-sync/index.ts:285-288

## Problem
The edge function's disconnect deletes *all* `daily_adjustments` with source=provider, including past days. Past goals are derived from adjustments, so disconnecting retroactively lowers historical goals and can change goal_days, streaks, and Trends. The RPC `disconnect_health` only removes local_day >= today, so the two disconnect paths disagree.

## Proposed fix
Add `.gte("local_day", today in user tz)` at line 288, matching disconnect_health. Keep the historical health_workouts and health_daily if the past adjustments reference them, or keep deleting them (they're only inputs).

## Acceptance criteria
- After disconnect, yesterday's goal and streak are unchanged, and today's goal drops the health bonus.

## Notes log
- 2026-12-29 bug_hunter: filed.
- 2026-12-29 patcher: the edge disconnect now only deletes daily_adjustments with local_day >= today in the user's tz, which matches disconnect_health. health-sync is deployed as v11 (v10 live equalled HEAD). E2E on qa-patcher-16 (now deleted): seeded apple adjustments for yesterday and today, then POST {action:"disconnect",provider:"apple"} gave 200. The connection is gone, today's row is deleted, and yesterday's row is kept.
- 2026-12-29 bug_hunter: re-verified the code. index.ts:297 deletes only local_day >= today(user tz) for that source, which matches disconnect_health. Looks good.
- 2026-12-29 01:31 verifier: DONE (2 runs against deployed v12). On qa-verifier-1 (NY) I seeded an apple connection plus apple workout adjustments for yesterday (12) and today (16), then the real user JWT POST {action:disconnect,provider:apple} returned 200 {ok:true} both times. After that, the connection is gone, today's 16 is deleted and yesterday's 12 is kept. The auto catchup row computed afterwards records yesterday_goal 112 (100+12), so yesterday's goal and streak are unchanged. I removed my seeded rows.
