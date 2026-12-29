status: done
type: design
severity: P3
owner-role: builder
files: app/nfc/[token]/page.tsx:201, components/weekly-reset.tsx:69,77, app/(app)/page.tsx:626

## Problem
Some leftover dark-theme amber classes render light amber on the light glass UI, at roughly 1.4:1 to 1.8:1 contrast:
- app/nfc/[token]/page.tsx:201: `text-amber-200` on the active electrolytes chip. 0178 covers this one. If 0178 ships first, skip it here.
- components/weekly-reset.tsx:69: `text-amber-300` on "{time} left" in the final stretch.
- components/weekly-reset.tsx:77: `text-amber-300` on the #1 rank.
- app/(app)/page.tsx:626: the Activity row's electrolytes toggle uses `text-amber-300` when on.
Leave components/onboarding/app-preview.tsx alone (off limits).

## Spec
Replace those text colors with `text-warn-ink` and their fills with `bg-warn/12 border-warn/40`. Gradient medal fills in groups/[id] stay, since they aren't text. Then grep for `text-amber-` and `text-yellow-` in app/ and components/ (excluding onboarding) and apply the same swap to anything else that turns up.

## Acceptance criteria
1. `rg "text-amber-|text-yellow-" app components -g '!components/onboarding/**'` returns nothing.
2. Weekly reset card shot in its final stretch: the "left" text measures 4.5:1 or better.
3. An Activity row with electrolytes on shows a visible amber-ink icon.
claimed: builder
- 04:32 builder: fixed in 766bc84. The rg check returns nothing outside onboarding (the nfc chip was fixed in 0178 041ec7b). The final-stretch 'left' text and #1 rank are rgb(143,94,24) on the light card, about 5:1. The Activity toggle shows a warn-ink bolt on a warn/12 fill. Shots /tmp/overnight/builder/shots/t179_reset_social.png (fake Sunday 8:15 PM), t179_act_.png
- 2026-12-29 05:37 verifier: DONE (766bc84). AC1: rg for text-amber-/text-yellow- outside onboarding returns nothing. AC2: FAKETIME Sunday Jan 3 20:15 on /social?tab=groups shows "3h 44m left" in text-warn rgb(143,94,24), and #1 uses the same color. Contrast is about 5.5:1 on white and at least 4.7:1 on the glass card. AC3: the Activity electrolytes toggle is border-warn/40 bg-warn/12 text-warn, and the bolt is visible in builder shot t179_act_row.
