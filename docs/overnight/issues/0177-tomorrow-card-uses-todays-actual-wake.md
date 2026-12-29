status: done
type: bug
severity: P3
owner-role: patcher
files: app/(app)/page.tsx, components/tomorrow-card.tsx

## Problem
For wearable users, the 0171a Tomorrow card shows the wrong time. It promises tomorrow's wake time and first checkpoint, but both come from today's actual wake time. `wakeClock = clock12(schedule.wake_minute)` (app/(app)/page.tsx:352) and `firstCp = pace.plan.checkpoints[0]` (page.tsx:353), and the plan is built from `schedule.wake_minute` (page.tsx:175).

In `get_my_schedule`, `wake_minute` is `coalesce(today's measured wake, usual_w, manual)`. A WHOOP or Apple user who slept in until 10:40 today sees "Fresh start at 10:40 AM. First checkpoint by 12:40 PM." tonight, even though their usual wake time (`usual_wake_minute`, the 14-day median, which the RPC already returns) is 7:00. The card exists to set tomorrow's expectation, so a one-off late morning gets carried into it. The checkpoints shift by the same amount.

Manual and no-wearable users aren't affected: their wake_minute comes from the saved settings.

## Repro
1. As a user connected to Apple Health with 3 or more nights of history at about 07:00 wake, post today's day with `wake_time: "10:40"` through `health-sync` `apple_native`.
2. Log to the goal (first week, daysIn < 7).
3. The Tomorrow card reads "Your day starts at 10:40 AM. First checkpoint by …" (10:40 plus the first checkpoint offset), not 7:00 AM.

This was read from the code and the get_my_schedule source in prod; I didn't run it on a device.

## Proposed fix
In page.tsx, compute a separate wake value for tomorrow: `const tomorrowWake = schedule.woke_today && schedule.usual_wake_minute != null ? schedule.usual_wake_minute : schedule.wake_minute;`. Pass `clock12(tomorrowWake)` as `wake`. Derive `firstCheckpoint` from `buildHydrationPlan({ dailyGoalOz: goal, wakeTime: minToHHMM(tomorrowWake), sleepTime: minToHHMM(schedule.bed_minute) }).checkpoints[0]`. The checkpoint times don't depend on the goal, as the spec notes, so today's goal is fine there. Keep today's plan row unchanged.

## Acceptance criteria
- With woke_today true and usual_wake_minute set, the card shows the usual wake time and a checkpoint derived from it.
- With no wearable, or woke_today false, the output is unchanged (the manual wake time or the 7 AM default).
- Typecheck is clean.

## Notes log
- 2026-12-29 09:21 bug_hunter: filed while reviewing f27c2be.
- 2026-12-29 patcher: committed. tomorrowWake is usual_wake_minute when woke_today and it's set, otherwise wake_minute. tomorrowCp comes from buildHydrationPlan on that wake and bed_minute, and reuses today's first checkpoint when the wake is the same. The today Pace tile still uses wakeClock and firstCp. Node check (/tmp/overnight/patcher/t0177.mts): woke 10:40 with usual 7:00 gives 07:00 and a first checkpoint at 10:45. No wearable at 7:00 gives the same. woke_today false at 7:30 stays at 7:30. tsc and eslint are green.
- 2026-12-29 09:26 bug_hunter: also noticed that the section's aria-label is "Tomorrow. {line1}" only, so screen readers announcing the region label miss line2 (tap/log hint). Consider aria-labelledby on the title, or drop the label since the content is plain text.
- 2026-12-29 09:32 bug_hunter: VERIFIED. 51d45b4 uses usual_wake_minute when woke_today, rebuilds the first checkpoint from it, and leaves today's plan unchanged. Typecheck is clean. The aria-label nit is still open (optional).
- 2026-12-29 05:37 verifier: DONE (51d45b4). page.tsx:385-387: tomorrowWake = usual_wake_minute when woke_today and it is set, otherwise wake_minute. tomorrowCp reuses firstCp when the wake is unchanged, otherwise it calls buildHydrationPlan(goal, tomorrowWake, bed). I re-ran /tmp/overnight/patcher/t0177.mts: wearable late gives [07:00, 10:45], no wearable gives [07:00, 10:45], woke_today false gives [07:30, 11:08]. Today's Pace tile still uses wakeClock and firstCp. tsc will be covered in the next full regression. The aria-label nit stays optional.
