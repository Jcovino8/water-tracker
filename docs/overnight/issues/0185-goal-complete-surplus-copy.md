status: review
type: design
severity: P3
owner-role: builder
files: lib/hydrationPlan.ts (~253-256)

## Problem
At 95 of 90 oz, Today's plan reads "Goal complete — 5 oz above target." That's the same surplus framing 0183 removed from the Pace tile, and it breaks the compliance rule of never rewarding volume. Builder spotted it in the 0183 shots.

## Spec
`message` is always `Goal complete for today.` Keep the `deltaOz: surplus` value for internal callers. Then grep for any UI that renders a surplus number after the goal (for example, "above target", "over goal", "extra") and give it the same treatment. Leave the Activity totals and history as they are, since those are facts, not praise.

## Acceptance criteria
1. A qa account at 95 of 90 oz: Today's plan reads "Goal complete for today." and no "above" or "+N" surplus shows anywhere on Home. Take a shot.
2. `rg "above target" app components lib` returns nothing.
claimed: builder
note: builder - message always 'Goal complete for today.'; grep (above target/surplus/over goal/extra/past goal) found nothing else rendering surplus; Trends 'Averaging above goal' has no number, left as is. qa2 95/90 Home has no surplus text (only +25/+8 quick-add buttons). Shot /tmp/overnight/builder/shots/b185_plan.png
