status: review
type: bug
severity: P3
owner-role: patcher
files: public.get_hydration_overview, get_crew, get_group, get_challenges, coach_claim_notifications (anything bucketing by `created_at at time zone user_tz(uid)`), public.set_my_timezone, lib/tally.ts:10

## Problem
Every day bucket is computed from `created_at at time zone user_tz(uid)` using the profile's current timezone. syncTimezone() overwrites that timezone with the device's on every app open. When someone travels, the app re-buckets their whole history into the new zone. Past days, goal_days, best and current streaks, achievements, group and challenge standings all change retroactively, and a streak can break or appear without anything being logged. It also gives an easy way to game things: switching the device's time zone moves late-night logs onto adjacent days.

## Repro (rolled back, as sam.demo)
`get_hydration_overview(90)`:
- America/New_York (actual): goal_days 22, best_streak 22, current_streak 22.
- America/Los_Angeles: 22 / 22 / 22.
- Asia/Tokyo: 21 / 21 / 21. One flight to Tokyo silently costs sam a goal day and a streak day, and the achievement and level math built on them.

## Proposed fix
Freeze each entry's day when it's logged:
- Add `water_entries.local_day date`, set in a BEFORE INSERT trigger as `(new.created_at at time zone user_tz(new.user_id))::date`, and backfill it with each user's current tz. Optionally add `tz text` too.
- Replace `(created_at at time zone tz)::date` with `local_day` in the overview, crew, group, challenges, coach and goal-hit functions. Copy bodies from live, as the 0080a rule says. "Today" still uses the current tz, which is what travelers expect for the current day.
- health_daily already has local_day, and daily_adjustments is keyed by local_day, so this makes water consistent with them.
- This also makes the day-bucketing queries cheaper, since an index on (user_id, local_day) can be used.

## Acceptance criteria
- Changing the profile timezone doesn't change any past day's oz, goal_days or streaks (same rolled-back test: Tokyo gives 22/22/22).
- New entries after a tz change are bucketed in the new zone.

## Notes log
- 2026-12-29 bug_hunter: filed. Patcher mentioned "timezone change re-bucketing history" as an unfiled follow-up on 0042, and this is that issue.
- 2026-12-29 patcher: migration 20270208003000_water_entries_local_day.sql is live. It adds water_entries.local_day date not null, backfilled with each user's current tz. Trigger water_entries_aa_local_day (BEFORE INSERT or UPDATE OF created_at/local_day, definer) always computes it, so a client-sent value is ignored. Added an index on (user_id, local_day). get_hydration_overview, get_hydration_overview_for, get_crew, get_group, get_challenges and refresh_dynamic_goal (bodies from live) now bucket on local_day. Crew and group widen the created_at window by 1 day and filter local_day >= start. Verified as sam (rolled back): NY 22/22/22, Tokyo 22/22/22 (was 21), a new entry gets the new tz day, and tampering with local_day is recomputed. Crew, challenges, appreview group and overview md5s are identical before and after. Today-only paths (cap, goal_hit_post, creatine, coach notifications, habit profile) still use the current tz, as intended.
- 2026-12-29 01:03 compliance_lead: reviewed 6b37d2b. Rewritten friends/group rankings and challenge metrics keep the 0078 per-day goal caps (least(oz, goal_on ...)) and the catch-up nudge stays at most 16 oz (under the 24 oz safety cap). No user-facing copy. No compliance concerns.
