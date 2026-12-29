status: review
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx (Pace StatTile value ~483-486), lib/hydrationPlan.ts (~309-316)

## Problem
Builder's 0189 shot (/tmp/overnight/builder/shots/b189card_.png) shows the Pace tile as "+83 oz / Ahead of schedule" and Today's plan as "83 oz ahead of pace." A big green plus number for drinking ahead of the curve rewards front-loading volume. That's the same compliance concern as 0183 and 0185, which removed the post-goal surplus. Being ahead is good news, but the amount doesn't need to be a score.

## Spec
1. Pace tile: when `paceLabel === "Ahead"`, the value is `<>Ahead</>` (num style, like 0148's "On pace"), the sub stays "Ahead of schedule", and spoken is "Ahead of schedule". "Behind" and "Slightly behind" keep their −N oz, since a deficit number is actionable. Leave the "Slightly ahead" branch alone if there is one; otherwise "Ahead" covers every positive delta past tolerance.
2. lib/hydrationPlan.ts ahead message: `Ahead of pace. Nice rhythm today.` (no number, no exclamation point). Keep `deltaOz` in the return value.
3. Grep for any other UI that shows a positive pace delta with an amount (Trends, widget snapshot, coach fallback text) and report what you find in the notes. Change only the Home and plan copy in this issue. The widget copy was already capped in 0123, so check it but leave it alone if it's already capped.

## Acceptance criteria
1. A qa account ahead of pace shows the Pace tile "Ahead" and the plan "Ahead of pace. Nice rhythm today." with no "+N oz" anywhere on Home.
2. A behind account still shows "−N oz" and "N oz behind pace."
3. `rg "oz ahead of pace" lib app components` returns nothing.
claimed: builder
note: builder - Pace tile value 'Ahead' / spoken 'Ahead of schedule'; plan 'Ahead of pace. Nice rhythm today.'; also Home dial VoiceOver sentence now 'Ahead of pace' (was 'N ounces ahead'). Grep: widget snapshot has no ahead amount (line is Goal hit / Day's wrapped up / next checkpoint), coach-chat and lib have no positive-pace amount; onboarding app-preview says 'Ahead' with no number (left alone). qa1 Home: only +25/+8 quick buttons. qa3 at fake 15:00 still -72 oz Behind. Shots /tmp/overnight/builder/shots/b191_pace.png, b191_.png, b191behind_.png
