status: done
type: feature
severity: P1
owner-role: builder
files: app/(app)/page.tsx, components/first-sip-card.tsx (new)

## Problem
After signup, a new user lands on a Home that reads `0 of 90 oz` and `Day 1 · Log your first drink` (0024), with the tour on top. Most people have already had something to drink by the time they sign up, so their real day starts with a deficit they have to work out and enter by hand. Time to first log is the strongest day-1 retention signal here (it's what first-week checklist 0027 item 1, the First Sip achievement and the habit profile all key off), and right now it takes a guess plus a slider or chip.

## Spec
One-time inline card at the very top of Home (above the dial), shown only when `noLogsEver` (0024) is true, the account is under 24 h old, and the local time is at least 60 min after wake time. It replaces the Add-to-Home-Screen card while it's visible.
- Moji `drop`; title `Had anything to drink yet today?`; body `Add it now so today's plan starts from where you are.`
- Four chips in one row (wrap allowed at Dynamic Type): `Not yet` | `A glass · 8 oz` | `My bottle · {bottle} oz` | `More…`
  - `A glass` / `My bottle` → `logWater(oz, { bottleName: "Earlier today", at: midpoint between wake time and now })`, then the normal first-log flow (First Sip achievement via 0046/0111, checklist tick), and the card collapses to `Added. Your plan's updated.` for 2 s before it disappears.
  - `More…` → `/manual-log?when=earlier` with the Earlier chip preselected (0002).
  - `Not yet` → dismiss forever (localStorage `fathom:firstsip:dismissed`). The tour can then start.
- The tour (0028) must not open while this card is visible. Start it once the card is resolved, or on the next visit.
- Cap: the card never offers more than one bottle (no "two bottles" chip), in line with compliance's min(bottle, 24) rule.

## States
- Before wake +60 min: the card doesn't show (the 0024 default stays).
- Log error: inline Notice `Couldn't add that. Try again.` and the chips stay.
- Offline: logWater queues. Show the same success text with `· saved offline`.

## Acceptance criteria
- Sign up a throwaway at 2 PM local and tap `My bottle · 24 oz`: Home shows 24 oz, the entry's time falls between wake and now, the checklist shows 1 of 5, First Sip unlocks once, and the tour starts afterward.
- `Not yet` means the card never comes back.
- Demo account never sees it.

## Notes log
- 2026-12-29 02:40 design_scout: filed. Measure with the existing track(): add `first_sip_prompt` {choice}.
- 2026-12-29 03:08 design_scout: review shots pass, design accepts. Small follow-ups are in 0148 (pace tile minus-with-check, 7-day tile on day 1, toggle off contrast).
- 2026-12-29 03:07 EST verifier: BACK TO OPEN. Throwaways qa-verifier-12/13/14 (fresh profiles, preSip.js wake=1:00, real now ~03:05). PASS: the card shows ('Had anything to drink yet today?...'). 'My bottle · 24 oz' gives 'Added. Your plan's updated.', dial 24 of 100, and one entry 'Earlier today' at 02:02:28, the midpoint of 1:00 and 3:05. The checklist shows '1 of 5' with 'Log your first drink' checked. The card doesn't return on reload. 'Not yet' hides it, and it stays hidden on reload in the same profile. FAIL (AC1: the tour starts after First Sip): about 2.5 s after the tap the tour step 'Today / The ring fills...' opens, then at about 6 s the 'ACHIEVEMENT UNLOCKED First Sip / Nice / See all' sheet opens underneath it, so two dialogs are on screen at once and the tour card sits over the achievement sheet (shot /tmp/overnight/verifier/v0138_after6.png; 2.5 s shot v0138_after.png). Reproduced on 2 accounts. Expected: the achievement moment first, then the tour once it's dismissed (or hold the tour while a celebration or achievement sheet is open). P3, non-blocking: 'Not yet' is per-device (localStorage). In a fresh profile qa-verifier-13 saw the card again after dismissing it; consider a server-side flag or skip. Repro: PRE=/tmp/overnight/builder/preSip.js node /tmp/overnight/verifier/v0138.mjs <fresh-throwaway> bottle.
- 2026-12-29 03:11 EST verifier: DONE (f9ca7b0 + 2c7d085). Fresh throwaways qa-verifier-15 and -16, fresh profiles, preSip.js. After 'My bottle · 24 oz', the only dialog from t+1 s through t+8 s is 'ACHIEVEMENT UNLOCKED First Sip'; no tour. After tapping Nice, the tour step 'Today / The ring fills...' opens alone, with dial 24 of 100 and 'Your first week 1 of 5' behind it (shot v0138b_nice.png). Same on both accounts. Earlier passes still hold: midpoint entry time, Not yet in the same profile, and the demo shows no card (the demo Home body has no 'Had anything to drink'). The known P3 (Not yet is per-device) stays with builder.
