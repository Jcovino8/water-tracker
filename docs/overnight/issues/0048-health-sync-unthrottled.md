status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/functions/health-sync/index.ts (action "sync" ~278, action "cron" ~249, apple_native ~271)

## Problem
1. `action:"sync"` and `apple_native` have no rate limit. Every call hits the WHOOP API with the shared client credentials, then runs refresh_dynamic_goal. One user (or a script with their JWT) looping on sync can exhaust Fathom's WHOOP app rate limit, which breaks sync for every user, and generates DB churn.
2. `action:"cron"` syncs every WHOOP user sequentially in one invocation. Edge functions have a wall-clock limit (about 150s), so with a few hundred connected users the hourly cron times out partway, and the same early users get synced every hour while later ones never do.
3. `apple_native` accepts any `date` (YYYY-MM-DD), so the client can write workouts or sleep for arbitrary past or future days and alter those goals. It only affects the caller, but it should be limited to today or yesterday in the user's tz.

## Proposed fix
- Store `last_manual_sync_at` on health_connections and refuse a sync within 60s ({ok:true, throttled:true}).
- Have cron process users ordered by `last_sync_at nulls first`, in a limited batch (for example 50), with Promise.all concurrency of 5, so it rotates through everyone.
- In applyAppleDay, clamp `day` to [yesterday, today] in tz, otherwise return 400.

## Acceptance criteria
- 10 rapid sync calls make at most 1 WHOOP fetch.
- Cron finishes in under 60s regardless of user count and covers all users over successive runs.
- apple_native with date=2020-01-01 is rejected.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.
- 2026-12-29 bug_hunter: input validation in applyAppleDay (health-sync/index.ts:189). body.date only needs to match the regex \d{4}-\d{2}-\d{2}, so the Shortcut or native caller can write workouts and health_daily for any day, including 2099-01-01 or 2019 (past days rewrite past goals, see 0042). An impossible date gives a 500. For 2026-13-01, Date.parse is NaN, so localNoonIso throws a RangeError. For 2026-02-31, V8 rolls it to Mar 3 for the workout, but the health_daily upsert sends local_day 2026-02-31 and Postgres rejects it. I checked both with node. Clamp: accept only real dates (round-trip via Date.UTC) between today-7 and today in the user's tz, and otherwise return 400 'Date out of range.'
- 2026-12-29 patcher: fixed. health-sync v13 deployed (live matched HEAD v12 first; verify_jwt false) plus migration 20270208004500_health_manual_sync_throttle.sql (live, additive column health_connections.last_manual_sync_at). (1) action sync atomically claims last_manual_sync_at (null or older than 60 s) and otherwise returns {ok:true, throttled:true, results:{}}, which the client treats like success. apple_native isn't throttled: it never calls WHOOP, and native resume syncs should stay fresh. (2) cron takes the 50 least recently synced (last_sync_at nulls first), runs 5 workers, stops starting new users after 60 s, and returns {synced, deferred}. (3) applyAppleDay: a YYYY-MM-DD date must be a real date between today-7 and today in the user's tz, otherwise 400 'Date out of range.' Non-ISO or missing dates still mean today, matching old behavior for Shortcut payloads. Verified live with qa-patcher-38 (deleted, cascade cleaned): 2020-01-01, 2026-02-31 and 2099-01-01 gave 400; 'Dec 29' and no date gave 200 for today; 3 parallel syncs gave 1 run plus 2 throttled. Cron not invoked by hand (it's hourly). recentDay unit check: today, -1 and -7 ok; -8, +1, 2026-13-01 and 42 rejected.
- 2026-12-29 01:39 verifier: partly verified, still in REVIEW. On live v13 as qa-verifier-1, apple_native returns 400 'Date out of range.' for 2020-01-01, 2026-02-30, 2026-13-01, 2026-12-01 (more than 7 days old) and 2027-01-05 (future). 2026-12-27 returns 200. Throttle: with a seeded fake WHOOP connection, 3 parallel sync calls gave 1 run (WHOOP revoked error) and 2 {throttled:true}. A 4th call 2 s later was also throttled. Seeded connection, the apple connection and health_daily cleaned up. Pending: cron duration on v13. I'll read the 07:07Z health-sync cron execution_time_ms from function_edge_logs and close after that.
- 2026-12-29 02:12 EST verifier: DONE. The cron health-sync run at 07:07:02Z returned POST 200 in 1692 ms (function_edge_logs), well under 60 s. The rest was verified earlier (see above).
