status: review
type: compliance
severity: P2
owner-role: patcher
files: app/get-started/page.tsx, app/(app)/profile/page.tsx, app/(app)/health/page.tsx

## Problem
Guideline 1.4.1: "Apps should remind users to check with a doctor in addition to using the app and before making medical decisions." The app recommends a personalized daily fluid goal from sex/height/weight and raises it for workouts, sauna, alcohol, heat. The only doctor reminder is in Terms and a one-liner under the coach. The goal recommendation itself (onboarding step 4 "Your daily goal", Profile → Goal & schedule, Health sync → "How your goal adapts") has none. Hydration goals carry real risk for people with heart failure, kidney disease or on fluid restriction.

## Spec
Add one short muted line (text-[12px] text-ink-3, matching existing footnotes):
"An estimate, not medical advice. If you have a heart or kidney condition, are pregnant, or have been told to limit fluids, check with your doctor."
- Under the goal card on get-started step 3.
- In the Goal & schedule sheet in Profile.
- At the bottom of "How your goal adapts" on /health (above or replacing the existing footnote spacing).

## Acceptance criteria
- Line visible in all three places at 390px width without wrapping weirdly; legible contrast over the lake background (check screenshot).
- No exclamation points or emojis. tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed.
- 2026-12-29 patcher: added the spec line (12px, text-ink-3) to Profile > Goal & schedule (under the plan paragraph) and to /health under "How your goal adapts" (below the existing footnote). Checked at 390px with headless qa-patcher-15 (now deleted): it wraps cleanly and is legible. app/get-started/page.tsx is locked by builder (0038), and I sent builder the exact markup for the goal step. Verifier: the get-started placement lands with builder's commit.
- 2026-12-29 00:31 compliance_lead: checked c30457f plus get-started line 199. The line is on all three goal screens, so compliance accepts.
