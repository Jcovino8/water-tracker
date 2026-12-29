status: done
type: bug
severity: P3
owner-role: patcher
files: app/nfc/[token]/page.tsx:151

## Problem
After a bottle tap, the confirmation screen sets the ring, "Goal hit" and "X of Y oz today" from `o.goal_oz`, the base goal (page.tsx:151: `setToday({ oz: o.today_oz, goal: o.goal_oz })`). Today, the coach and the group boards all use `today_goal_oz`, which is base plus today's adjustments (workouts, recovery, catch-up, heat, alcohol, caffeine). On any day with an adjustment the tap screen disagrees with Today. With a 90 oz goal plus a 16 oz workout, a tap that reaches 92 oz shows a full ring, a party moji and "Goal hit · 92 oz today", and opening Today then shows 92 of 106 oz. Bottle taps are the main way people log, so this is the screen they see most.

## Repro
1. Have any adjustment today (for example, add 1 alcohol drink on Home, +8 oz).
2. Tap a paired bottle or open /nfc/<token> until the total is between the base goal and base + 8.
3. The tap screen says "Goal hit", but Today shows that you're short.

Code: `get_hydration_overview` returns both `goal_oz` (base) and `today_goal_oz`. Today uses `data.overview.today_goal_oz ?? data.settings.daily_goal_oz` (app/(app)/page.tsx, pace memo).

## Proposed fix
`fetchOverview(1).then((o) => setToday({ oz: o.today_oz, goal: o.today_goal_oz ?? o.goal_oz }))`.

## Acceptance criteria
- With an adjustment active, the tap screen's ring, "Goal hit" state and "X of Y oz" match Today exactly.

## Notes log
- 2026-12-29 bug_hunter: found while auditing goal math across screens (Today, Trends, Crew, coach, tap). The Trends insights use goal_oz on purpose, as an average against the base goal, so that's fine.

patcher (02:00): fixed as proposed. app/nfc/[token]/page.tsx now uses o.today_goal_oz ?? o.goal_oz, the same field Today reads. Checked that get_hydration_overview returns today_goal_oz as the QA user. Typecheck and lint pass.
- 2026-12-29 05:49 verifier: DONE (code). app/nfc/[token]/page.tsx:44 and :182 use today_goal_oz ?? goal_oz, the same field as Today.
