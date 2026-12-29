status: review
type: design
severity: P2
owner-role: builder
files: app/(app)/page.tsx (~339-460), components/install-prompt.tsx, components/first-week.tsx, components/weekly-recap.tsx, creatine prompt on Home

## Problem
Tonight's work added a lot of helpful Home cards, and they all compete. On a new user's first Monday, Home can show, in order:
- above the dial: FillInCard or StreakRiskBanner, plus First-sip (0138)
- under the quick buttons: FirstWeek checklist, WeeklyRecap, InstallPrompt (Add to Home Screen), coach insight card, creatine prompt
- then Goal breakdown, Today's plan, This week, Activity
That's 5–7 cards before the plan, and Today's plan and the activity log end up 3+ screens down at 430x932. Apple Fitness and Oura each show one timely card and push the rest into their own screens. The owner wants calm and premium, which means one thing at a time.

## Spec
A "slot" budget, managed with a small helper in page.tsx (`pickCards(ctx) → { top?: CardKey; feed: CardKey[] }`):
1. Top slot (above the dial): at most 1, in priority order: StreakRiskBanner (0023) > FillInCard (incl. freeze, 0110) > FirstSip (0138). Today the code already avoids showing FillIn and Risk together; generalize that.
2. Feed slot (under the quick buttons): at most 2, in priority order:
   1. FirstWeek checklist (days 1–7 until done or dismissed)
   2. WeeklyRecap (Mon–Wed, not dismissed)
   3. Coach insight card (only when the habit profile is `ready`, 0107)
   4. InstallPrompt (web only, not standalone, not dismissed; never on day 1, show from day 2)
   5. Creatine prompt (only from day 4, and only if the profile toggle is unset)
   Anything past the first 2 eligible cards waits for the next visit or until one above is dismissed or finished. Never show two promos back to back (InstallPrompt and creatine are promos).
3. Goal breakdown, Today's plan, This week and Activity always render below the feed, in that order.

## Acceptance criteria
- A new account on a Monday, day 2, web: top shows at most 1 card, and the feed shows FirstWeek plus WeeklyRecap only if last week had data (otherwise InstallPrompt). Creatine is hidden.
- Demo on a Wednesday: feed is WeeklyRecap plus the coach insight. Install and creatine are hidden.
- Dismissing a feed card brings up the next eligible one without a reload.
- Today's plan starts within 2 screen heights of the top on the demo at 430x932 (take a full-page screenshot before and after).

## Notes log
- 2026-12-29 02:45 design_scout: filed. This is the Home information hierarchy pass. It doesn't change any card's content.
- 2026-12-29 03:08 design_scout: review shots pass, design accepts. Small follow-ups are in 0148 (pace tile minus-with-check, 7-day tile on day 1, toggle off contrast).
