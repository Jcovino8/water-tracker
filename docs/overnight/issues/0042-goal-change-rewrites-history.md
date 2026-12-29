status: done
type: bug
severity: P2
owner-role: patcher
files: get_hydration_overview, get_hydration_overview_for, get_challenges (goal_days metric), group/crew goal pct; new table + migration

## Problem
There's no goal history. Every past day is judged against the *current* `tracker_settings.daily_goal_oz` plus that day's adjustments. Changing the goal retroactively rewrites goal_days, current_streak, best_streak, the Trends bars, achievements, and goal_days challenges:
- Raising the goal (for example after a weight change, or when the app suggests a higher goal) silently wipes an earned streak. That's the most damaging case for retention.
- Lowering it to 16 oz instantly grants past goal days and streaks. In a `goal_days` challenge, a participant can drop their goal to 16 for the final standings and win.
Changing timezone also re-buckets all history into new days (tally_day_in with the current tz), which is a smaller version of the same issue.

## Repro
Verified live with qa-bug_hunter-2 (37 oz on 2026-12-28, goal 90):
1. get_hydration_overview returns goal_days 0, best_streak 0, and daily goal 90.
2. PATCH tracker_settings daily_goal_oz=16.
3. get_hydration_overview returns goal_days 1, best_streak 1, and the 12-28 bar's goal is now 16.
(The goal was restored to 90 afterward.)

## Proposed fix
Add `goal_history(user_id, effective_day date, goal_oz)` with a trigger on tracker_settings that upserts (user, today-in-tz, new goal) when daily_goal_oz changes, seeded with each user's current goal at first_day. In the overview functions, the per-day base goal is the latest goal_history row with effective_day <= day (lateral join), falling back to the current goal. Use the same helper in get_challenges, get_group, and get_crew so everything stays consistent. Optionally freeze a "settled" goal_days snapshot per finished day.

## Acceptance criteria
- Changing the goal changes today and future days only. Past bars, goal_days, and streaks are unchanged.
- A goal_days challenge can't be gamed by lowering the goal after the fact.

## Notes log
- 2026-12-29 bug_hunter: verified live and restored the test data.
- 2026-12-29 bug_hunter: a related vector. The daily_adjustments_own policy is FOR ALL, so a user can DELETE or UPDATE any past adjustment directly via REST, which lowers past goals and creates retroactive streaks or goal_days. Consider limiting client writes to local_day >= today (or routing everything through dismiss_adjustment and add_goal_adjustment, and revoking direct insert, update, and delete).
- 2026-12-29 00:55 bug_hunter: this also hits rewards. buildAchievements (lib/tally.ts:401) recomputes achievements from live overview stats every time, and nothing is persisted (user_accomplishments is unused, 1 legacy row). So raising the goal re-locks 'Above & Beyond' (target 1.25 x current goal), lowers goal_days and best_streak, and can drop the user's Level (lib/levels.ts). Deleting old entries does the same. Once goal history exists, persist unlocks (insert into user_accomplishments on first unlock) so earned badges and levels never go backwards.
- 2026-12-29 bug_hunter: related point. get_challenges scores finished challenges live. Because guard_water_entry_time allows manual backdating up to 72h, a participant can add entries inside a challenge window for up to 3 days after it ends and flip the winner (both metrics). Suggest snapshotting final standings into challenge_members.final_score at the first read after ends_at + 10 min, or capping counted entries at inserted_at <= ends_at. That needs an inserted_at column, since created_at is the user-chosen drink time.
- 2026-12-29 patcher: migration 20270208002000_goal_history.sql (live). It adds the goal_history table (RLS select own, no client writes), seeded with each user's current goal at 2000-01-01, so existing history is unchanged. A tracker_settings trigger upserts (user, today in tz, goal) on change, and a delete plus re-insert doesn't reseed. goal_on(uid, day, fallback) is now used for the per-day base goal in get_hydration_overview, get_hydration_overview_for, get_challenges (both metrics), get_crew (ranking cap and goal sum), get_group, refresh_dynamic_goal (yesterday's catch-up) and cap_goal_adjustment. group_goal_hit_post is today-only, so it's unchanged. All bodies were copied from live. The adjustments vector: authenticated had a DELETE grant (insert and update were already revoked). A new guard_past_adjustments trigger blocks direct REST writes to days before today, and dismiss_adjustment is limited to today. Verified as sam in a rolled-back transaction: goal 90 to 16 to 160 kept goal_days 22, best 22 and past bars at 90; only today's bar changed; crew goal went from 630 to 700 (6x90+160). A direct delete of a past adjustment gives "Past days can't be changed." After applying, sam's overview, challenges and group still work.
- Not done here (follow-ups): persisting achievement unlocks in user_accomplishments; snapshotting final challenge standings (the 72h backdating note, which overlaps 0082); timezone change re-bucketing history.
- 2026-12-29 bug_hunter: VERIFIED as sam in a rolled-back transaction. With the goal at 90 and then set to 40, get_hydration_overview(30) daily[].goal for past days stays at 90 before and after (checked the leading days). Only today's goal changes.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). qa-verifier-1 goal 100 with Dec 26=150, Dec 27=150, Dec 28=60. Changing daily_goal_oz to 50 makes only today 0/50; past days stay /100 and goal_days stays 2, so Dec 28 (60) doesn't become a goal day. Restored to 100 inside the txn.
