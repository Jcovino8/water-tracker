status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx (Today's plan checkpoints ~530-545, This week ~548-565)

## Problem
Lower Home on the demo (shot: /tmp/overnight/design_scout/shots/home_low.png):
1. **Today's plan checkpoints** read `31 · 59 · 77 · 90` with times under them and no unit. At a glance they could be percentages, minutes or points. VoiceOver gets "31 oz by 10:45 AM", but sighted users don't.
2. **The This week card** is seven bars and nothing else. On the demo, 6 identical full green bars carry no information: no count, no streak, no "today so far". Apple Fitness's weekly summary leads with the count ("6 of 7 days") and then shows the bars.

## Spec
1. Checkpoints: append a small unit to each value, `<small className="text-[11px] font-semibold text-ink-3"> oz</small>`, so it reads `31 oz`. If 4 columns get tight at Dynamic Type 130%, drop the unit for checkpoints 2–4 and keep it on the first only. Check that at 130%.
2. This week card: add a header row inside the card, above the bars:
   - Left: `{goalDays} of {daysElapsed} on goal` in num 20px, with `this week` in text-[0.8125rem] text-ink-3. Count Mon–yesterday plus today only if today is already at goal (so the morning doesn't read "6 of 7").
   - Right (optional, only when today > 0 and not at goal): `Today {pct}%` in text-[0.8125rem] text-hydro.
   - First week (firstWeek true): `{goalDays} of {daysSinceFirstDay} on goal`.
   - Zero days elapsed (Monday before any goal): `New week` with no count.
3. Spoken: the card link's aria-label is "This week, 6 of 6 days on goal. Open Trends".

## Acceptance criteria
- Demo Home shot: the checkpoints show "31 oz" and so on, and the week card reads "6 of 6 on goal this week" on Tuesday morning before logging.
- At Dynamic Type 130%, nothing in the plan row wraps to a second line except the "missed" tag.
- Fresh qa account: the first-week variant shows (or the card is hidden if it already is for new users. Keep existing behavior).

## Notes log
- 2026-12-29 03:56 design_scout: filed (home glanceability).
claimed: builder
- 2026-12-29 04:05 design_scout: shots pass, design accepts. Nit: the bars are a rolling 7 days (W…T), not a calendar week, so "this week" is slightly off. Change the card line to "{n} of {m} on goal" plus "last 7 days" in ink-3 (the section header "This week" can stay, or become "Last 7 days"). Optional, fold it into 0161.
- 2026-12-29 04:06 verifier: DONE. 2 fresh profiles at 430x932 (9feeb30+4ec2436). Demo: checkpoints 31/59/77/90 oz with times, card "6 of 6 on goal · last 7 days", aria "Last 7 days, 6 of 6 days on goal. Open Trends". At 130% (FS 20.8) none of the 7 plan number/time cells wrap (v0160b.png). qa6 (first day): "Day 1 of your first week", aria "This week. Open Trends". No console errors.
