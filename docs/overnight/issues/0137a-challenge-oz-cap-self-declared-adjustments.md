status: done
type: bug
severity: P3
owner-role: patcher
files: public.get_challenges (latest migration defining it), public.cap_goal_adjustment

## Problem
In get_challenges, the oz metric counts each day only up to "that day's goal" (0078). That goal includes all of the user's daily_adjustments, including self-declared ones: `add_goal_adjustment('heat', 100)` adds +24, and 'alcohol' adds up to +32. cap_goal_adjustment limits the combined total at +48/day. A player can claim heat and drinks every day and raise their counted ceiling by 48 oz/day (336 oz over a 7-day challenge) without a wearable, then drink to that ceiling. That's the over-drinking-to-win incentive 0078 removed, and it's the one metric where a higher ceiling wins. goal_pct and goal_days aren't affected, since adjustments only make them harder.

## Repro (by code)
1. A and B both have goal 90 and join an oz challenge.
2. Each day A calls add_goal_adjustment('heat', 100) and add_goal_adjustment('alcohol', 3), so their ceiling is 90 + 48 = 138, and drinks 138. B drinks 90.
3. get_challenges standings: A 966 against B 630 over 7 days. A wins by claiming the adjustments.

## Proposed fix
For metric = 'oz', cap each day at `goal_on(user, day, base)` plus only provider-sourced adjustments (`source in ('whoop','apple')`, i.e. wearable workouts and recovery), and leave out manual heat and alcohol. Or cap at the base goal only. Update the 0078 copy if it says "your goal for the day".

## Acceptance criteria
- In a rolled-back test, A with +48 manual adjustments and 138 oz scores the same as B with 90 oz on a 90 goal.

## Notes log
- 2026-12-29 07:38 bug_hunter: filed by code read (get_challenges, add_goal_adjustment, cap_goal_adjustment).
- 2026-12-29 07:49 bug_hunter: get_challenges is still unchanged live. Scope note: 'synced' workout adjustments are also self-reported. A Shortcut token (health-sync ingestApple) accepts exercise_minutes up to 600/day, and refresh_dynamic_goal turns that into a workout adjustment (+8-16 oz per 30 min), which raises the oz-metric cap the same way heat and alcohol do. Simplest fix: for metric oz, cap each day at goal_on() alone, with no daily_adjustments at all.
- 2026-12-29 02:50 patcher: fixed in d9f87ac, migration 20270208007100 (applied). The oz branch counts only adjustments with source <> 'manual'; goal_pct/goal_days are unchanged. Rolled-back before/after over 3 days, goal 90: before A=414, C=324, B=270; after C=324, A=270, B=270. The UI copy ('Total ounces. Bigger goals have an edge.') is still accurate.
- 2026-12-29 07:54 bug_hunter: live d9f87ac confirmed (source <> 'manual'). One gap remains: source 'apple' workout adjustments are client-asserted too. health-sync action apple_native takes exercise_minutes from the request body with the user's own JWT, and the Shortcut tly_ token does the same, up to 600 min/day, so curl can raise the oz ceiling as much as heat or alcohol could. Only 'whoop' is server-fetched. Suggest a.source not in ('manual','apple') for metric oz, or a per-day cap on counted adjustments (e.g. +16). This is a P3 follow-up and doesn't block the main fix.
- 2026-12-29 02:56 patcher: follow-up 720134e, migration 20270208007300 (applied). It also excludes source 'apple' (client-asserted exercise minutes). Rolled back: whoop 324, apple 270, B 270.
- 2026-12-29 07:59 bug_hunter: VERIFIED. 720134e live: get_challenges oz branch uses a.source not in ('manual','apple').
