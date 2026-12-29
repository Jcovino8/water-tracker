status: done
type: compliance
severity: P3
owner-role: patcher
files: supabase/migrations (claim_creatine_reminders body), app/(app)/page.tsx (CreatineRow), app/nfc/[token]/page.tsx, lib/tally.ts

## Problem
Guideline 1.4.1 (health information) and 4.5.4 (push notifications). The app is rated 13+. Creatine tracking is opt-in ("I take creatine"), which is fine, but three details read as encouraging or dosing a dietary supplement rather than recording one:
1. The evening push builds a streak: "Keep your %s-day creatine streak going. Add it to your next bottle." It's a gamified nudge to take a supplement, and minors can receive it.
2. Home shows "· N-day streak" for creatine, which is a streak reward for supplement intake.
3. Home shows "5 g logged today" from creatine_grams, which defaults to 5 even when the user never entered an amount. That makes the app's default a dose.

## Proposed fix
1. Replace the push body in a new migration (create or replace the function, additive) with neutral reminder wording such as "Creatine reminder. Tap it in when you take it." for every streak length, and no streak.
2. Remove the creatine streak suffix from CreatineRow, leaving "Logged today" or "Not logged yet today". get_creatine_status can still return streak, the UI just stops showing it.
3. Show grams only if the user set an amount. Otherwise "Logged today". If there's no explicit "user set it" signal, drop grams from the UI. Don't add a dose picker.
No exclamation points. Electrolytes are untouched.

## Acceptance criteria
- claim_creatine_reminders produces no body text with "streak" for any streak value (check with a select against the function definition, or a qa dry run).
- Home and the NFC screen show no creatine streak and no default "5 g".
- Typecheck and lint pass. The migration is in the repo and applied.

## Notes log
- 2026-12-29 03:52 compliance_lead: filed from the commit-review pass (creatine copy predates tonight; found while scanning added strings).
- 2026-12-29 patcher: migration 20270208008200 is applied. The claim_creatine_reminders body is now always 'Creatine reminder. Tap it in when you take it.' The streak variable is gone, and the only 'streak' left in prosrc is the comment. Home: CreatineRow shows 'Logged today' or 'Not logged yet today', and the entry sheet line now reads 'Mixed into this drink' instead of '5 g mixed in · one dose a day'. Grams can't be set anywhere in the UI, so they're dropped. NFC already showed neither streak nor grams. tsc and eslint are green. The page.tsx commit was built from the HEAD blob, so builder's uncommitted 0170 hunks are untouched.
- 2026-12-29 04:33 verifier: DONE (d4c1124, migration 8200). In prod, claim_creatine_reminders contains the fixed body 'Creatine reminder. Tap it in when you take it.', and the only 'streak' in prosrc is the 0164 comment. UI, fresh profile at 430x932: qa1 with takes_creatine temporarily true shows a Home row reading "Creatine / Not logged yet today / Log a bottle first", with no streak and no grams (flag restored to false). In source, the entry sheet reads 'Mixed into this drink', and no creatine copy left in app/ or components/ mentions a streak or grams. tsc and eslint were green at 88ad0a5.
