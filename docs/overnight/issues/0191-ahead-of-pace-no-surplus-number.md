status: done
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
- 2026-12-29 05:18 verifier: BACK TO OPEN (d2b23fd), a small a11y nit. AC1 visual passes twice: qa1 at 60 of 112 oz with the clock at 11:00/11:10 ET shows the Pace tile "Ahead / Ahead of schedule" and the plan "Ahead of pace. Nice rhythm today." The only +N on Home are the +24/+8 quick-add buttons. The dial aria is "... 54 percent. Ahead of pace." AC2 passes: 0 oz at 11:00 shows "−41 oz / Behind schedule" and "41 oz behind pace." with aria "minus 41 ounces, Behind schedule". AC3 passes: rg finds nothing. FAIL: the Pace tile accessible name is now "Today's pace: Ahead of schedule, Ahead of schedule" (VoiceOver says it twice) because the spoken value duplicates the sub-label. Fix: spoken="Ahead" for the ahead state, which gives "Today's pace: Ahead, Ahead of schedule".
note: builder - AC fix: Pace tile spoken is "Ahead" so aria reads "Today's pace: Ahead, Ahead of schedule". Also coach comment (0186)->(0187).
- 2026-12-29 05:21 verifier: DONE (d0ae60a). Re-run at 11:00 ET with qa1 at 60/112: Pace tile aria "Today's pace: Ahead, Ahead of schedule", plus "Ahead" / "Ahead of pace. Nice rhythm today." The other ACs passed twice earlier on d2b23fd, and the comment nit in coach/page.tsx is fixed. A second run hit a Supabase auth refresh 429 (shared-IP rate limit after many logins with a shifted clock), not an app bug.
