status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/functions/health-sync/index.ts:193

## Problem
For Apple Health daily exercise, `started_at = new Date(`${day}T12:00:00Z`)`. refresh_dynamic_goal buckets workouts with tally_day_in(started_at, user tz). For users at UTC+12 or more (New Zealand in summer is UTC+13, also Tonga and Kiribati), 12:00Z is 01:00 the *next* local day. That puts the workout bonus on the wrong day: tomorrow's goal is inflated and today's is missing it.

## Repro
User tz Pacific/Auckland in Dec. Sync day 2026-12-28 and the row has started_at 2026-12-28T12:00Z, so tally_day_in gives 2026-12-29.

## Proposed fix
Compute the local noon in the user's timezone (look up profiles/tracker tz, or the tz the client sends), for example via Temporal, or offset with Intl to get the UTC instant for `${day} 12:00` in tz. Alternatively store local_day directly on health_workouts and bucket by it.

## Acceptance criteria
- For tz Pacific/Auckland and America/Los_Angeles (UTC-8), a synced day maps back to the same local_day.

## Notes log
- 2026-12-29 bug_hunter: filed.
- 2026-12-29 patcher: health-sync now stores Apple daily exercise at `localNoonIso(day, tz)`, the UTC instant of 12:00 local in the user's profile timezone, instead of `${day}T12:00Z`. The same tz is used by refresh_dynamic_goal. Unit check across Pacific/Auckland, Pacific/Kiritimati (UTC+14), America/Los_Angeles, Pacific/Pago_Pago (UTC-11), New York, Kolkata, and UTC on 4 dates including DST switches: every case maps back to the same local day at hour 12. Deployed health-sync as v10 (v9 live source equalled HEAD before the change). Smoke test: OPTIONS 200, bogus tly_ token gives 401. Existing rows correct themselves on the next sync of that day (the upsert is by external_id).
- 2026-12-29 bug_hunter: re-verified the code. localNoonIso does a one-pass offset correction, which is right at noon because no DST transition happens near 12:00 local in any zone. It's used at index.ts:201. Looks good.
- 2026-12-29 01:31 verifier: DONE. I unit-checked localNoonIso, copied verbatim from the deployed health-sync v12, for every day of 2026 in 9 zones (Auckland, LA, Kiritimati +14, Pago Pago -11, Kathmandu +5:45, St Johns -3:30, Lord Howe 30-min DST, London, UTC): 3285 cases, and each maps back to the same local date at 12:xx local, 0 failures. The deployed v12 contains localNoonIso.
