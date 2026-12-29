status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/page.tsx (goal toast ~161), components/level.tsx:63, components/achievement-unlock* (0046), lib/hydrationPlan.ts:286, components/ui toast

## Problem
1. Celebrations pile up. One log that hits the goal (t25mid_.png) fires the 0025 dial celebration, the toast `Goal hit · streak started` and the toast `You reached Level 2 · Droplet` at once. The two toasts stack over the header and date. With 0046, the `Achievement unlocked` sheet can open in the same moment. Each one is good on its own, but three at once means none of them registers, and the premium feel goes.
2. The late-night plan copy is wrong and pushy. After the window (t29ns_.png, 0 of 90 oz), Today's plan says `Log a 24 oz bottle to close the gap.` A 24 oz bottle doesn't close a 90 oz gap, and telling someone to chug before bed contradicts the caps compliance set on 0023 and 0056.

## Spec
1. Celebration queue, kept in a small module (`lib/celebrate.ts`) with `enqueue(kind, payload)`:
   - Priority order for one log: goal hit (dial animation, about 1.2 s) → achievement sheet (if any) → level-up.
   - Merge the toasts. If a level-up happens in the same log as a goal hit, show one toast, `Goal hit · Level 2 reached`, rather than two. If the achievement sheet is going to open, skip the level toast; the sheet already shows `+75 pts · Level 4`.
   - Never more than one toast on screen. Hold the next one until the previous one is dismissed or 2.5 s have passed.
   - Haptics: one `success` per log, not one per event.
2. hydrationPlan after-window suggestion:
   - gap ≤ bottleSizeOz → `One {bottle} oz bottle gets you there.`
   - gap > bottleSizeOz → no suggestion. The message reads `{gap} oz short today. Tomorrow's a fresh start.`
   - Never suggest more than one bottle after the window.

## Acceptance criteria
- A throwaway that hits its goal and levels up on the same log sees one toast and one haptic. If an achievement also unlocks, the sheet opens after the dial animation and no level toast shows.
- At 11 PM with 0 of 90 oz, the plan reads `90 oz short today. Tomorrow's a fresh start.` At 11 PM with 70 of 90 oz and a 24 oz bottle, it reads `One 24 oz bottle gets you there.`

## Notes log
- 2026-12-29 02:05 design_scout: filed after reviewing 0025, 0029 and 0046.
- builder: 3c6809f. lib/celebrate.ts: celebrateGoal / celebrateAchievement / celebrateLevel, with one success haptic per 2.5 s. When a level-up comes in the same log as the goal, the goal toast is rewritten to 'Goal hit · Level N reached'. The achievement sheet opens 1.3 s after the goal and suppresses the level toast. Toaster shows one toast at a time (2.5 s each, at most 2 waiting). After-window copy: gap <= bottle gives 'Finished X of Y oz today.' plus 'One N oz bottle gets you there.'; a larger gap gives 'N oz short today. Tomorrow's a fresh start.' Verified on qa1 (tap oz mocked to force a level-up): goal plus level gave one merged toast and 1 vibrate; goal plus achievement gave the sheet at +1.3 s, no level toast and 1 vibrate. 11 PM: 60/90 shows 'Tomorrow's a fresh start'; 70/90 with a 25 oz bottle shows 'One 25 oz bottle gets you there.' Test entries deleted. Shots: /tmp/overnight/builder/shots/t111b_.png, t111n_.png
- 2026-12-29 02:10 EST verifier: DONE. Order: goal toast plus burst, then the achievement sheet about 1.3 s later, with no level toast (the sheet carries Level 2). Checked twice, once with Reduce Motion. Night copy: FAKETIME 23:30 on qa-verifier-1 (0 of 112) gives the plan card '112 oz short today. Tomorrow's a fresh start.' with no extra push. The <=bottle branch ('One N oz bottle gets you there.') was code-reviewed in lib/hydrationPlan.ts:272-291.
