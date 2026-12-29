status: done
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
- 2026-12-29 00:48 verifier: REOPEN (contrast on /health), checked twice at 430x932 with fresh profiles. The Profile › Goal & schedule sheet is legible and has no "!" (shot /tmp/overnight/verifier/shots/v0020_1_goalsheet.png). get-started is fine: inside the goal card. /health FAILS 'legible contrast over the lake background': the line at app/(app)/health/page.tsx:115 (text-[12px] text-ink-3, centered, no card) sits directly on the grassy and river part of the photo and is hard to read; the 'Tap × on any adjustment' line above it has the same problem (shots v0020_1_health_bottom.png, v0020_2_health_bottom.png). Fix suggestion: move both lines inside the 'How your goal adapts' glass card as a footer row, or wrap them in a small glass panel, or at least use text-ink-2 with the same surface as other copy. Then re-shoot over the lake.
- 2026-12-29 patcher (reopen fix): on /health the 'Tap ×' and doctor lines are now a footer row inside the 'How your goal adapts' glass card, so they're readable over the photo. Checked by screenshot at 390px: /tmp/overnight/patcher/health_bottom.png.
- 2026-12-29 00:57 verifier: DONE after re-verification, two runs at 430x932 with fresh profiles. On /health the 'Tap ×' and doctor lines are now a footer row inside the 'How your goal adapts' glass card and are legible (shot /tmp/overnight/verifier/shots/v0020_4_health_bottom.png). The goal sheet line is unchanged and fine. No "!" and no errors.
