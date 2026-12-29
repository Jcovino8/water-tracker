status: open
type: compliance
severity: P2
owner-role: builder
files: lib/tally.ts (buildAchievements), lib/levels.ts, supabase/migrations (get_my_tap_oz)

## Problem
Two parts of the points and levels system still reward drinking well past the goal, which is the 1.4.1 incentive that 0078, 0058 and 0100 removed elsewhere.
1. The "Above & Beyond" achievement (lib/tally.ts, key `above`) is "Beat your goal by 25%", worth 40 points. With a 128 oz goal that means 160 oz in one day, and the unlock sheet from 0046 now celebrates it.
2. Level points come from tapped ounces (lib/levels.ts tapPoints: 5 points per 100 oz). get_my_tap_oz() sums every NFC entry with no per-day cap, so each extra bottle past goal earns more points.

## Rationale
Guideline 1.4.1 says apps must not encourage use that risks physical harm. Overhydration (hyponatremia) is a real risk, and a reviewer who sees "Beat your goal by 25%" in a hydration app with leaderboards may flag it. The app's convention is that nothing ranks, praises or rewards volume above the user's own goal.

## Proposed fix
1. Keep the key `above` so stored or derived state still lines up, but redefine it as a goal-based feat with no extra volume. Suggestion: "Perfect Week: Hit your goal every day Monday through Sunday" (or another target that doesn't need more than 100% of goal on any day). Keep 40 points. Users who already unlocked it may lose it, which is acceptable. Or grandfather them if a stored flag exists. Don't add a new table just for this.
2. Cap tap points per day at that day's goal. Add an additive migration that changes get_my_tap_oz to `sum(least(day_tap_oz, goal_on(user, day, ...)))` grouped by local_day, reusing goal_on as 0078 does. lifetime_oz and the "1,000 oz Club"/"Ocean"/"Reservoir" achievements can stay raw, since a lifetime total grows with consistency and no single day needs to go past goal.

## Acceptance criteria
- `rg -n -i "beat your goal|by 25%" lib app components` finds nothing.
- No achievement target needs more than 100% of goal on any single day.
- As sam (rolled back): a day with 200 oz tapped and a 100 oz goal adds at most 100 oz to get_my_tap_oz. A day under goal counts in full.
- Levels for the demo accounts change by at most a level, and the unlock sheet doesn't fire falsely on load.
- Lint and typecheck pass.

## Notes log
- 2026-12-29 01:43 compliance_lead: filed while reviewing 535720e (0046 unlock sheet).
