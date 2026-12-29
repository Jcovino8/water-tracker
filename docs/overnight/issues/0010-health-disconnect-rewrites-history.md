status: review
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
