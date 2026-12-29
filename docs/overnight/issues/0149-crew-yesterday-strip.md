status: done
type: feature
severity: P3
owner-role: builder
files: app/(app)/social/page.tsx (~118-125), lib/tally.ts (fetchCrew ~224), new additive migration (get_crew_yesterday) only if needed

## Problem
For the first several hours of every day, Crew → Friends → Today is four rows of "0 oz · 0%" (demo shot: /tmp/overnight/design_scout/shots/crew_now.png, 2:59 AM). That's exactly when people open the app on waking, and the social tab has nothing to show. Strava and Apple Fitness sharing lead with recent friend activity ("Priya closed all rings yesterday"), not an empty board. Yesterday's results are real, motivating, and don't spam.

## Spec
1. Show only when the Today segment is selected and every row is unranked (the same condition as "New day. First to log takes the lead."). Replace that line with a glass card:
   - Caption (caps, text-ink-3): `Yesterday`
   - Line (text-[0.9375rem] font-semibold): `{n} of {m} hit their goal` (m = you plus visible friends with friends_can_view_summary). When n = m: `Everyone hit their goal`. When n = 0: `A fresh start for everyone`.
   - An avatar row (28px, overlap -6px, up to 5, then "+k") of the people who hit, each with a small check badge (Moji check at 12px), in order of the time they hit their goal (earliest first). No oz amounts and no percentages. It's a goal-hit signal, not volume (compliance 0078/0123).
   - Sub (text-ink-3, 0.8125rem): `First to log today takes the lead.`
2. Tapping an avatar opens the existing friend sheet (cheer/nudge), so the strip adds no new actions.
3. Data: reuse get_crew if it can take a day offset. Otherwise add an additive SQL function `get_crew_yesterday()` returning `[{id, hit boolean, hit_at timestamptz}]` for the caller and accepted, unblocked friends who share summaries, using each user's own local day and goal_on(...) for yesterday. Security definer, same visibility rules as get_crew, granted to authenticated only.
4. Respect blocks: filter `blocked` client-side, as the board does now.

## States
- Loading: no strip (don't flash a skeleton for a secondary element).
- Error: no strip, with the original "New day" line as the fallback.
- Solo (no friends): no strip. The existing empty state stays.
- After anyone logs today: the strip disappears and the normal board shows.

## Acceptance criteria
- Demo at 430x932 before anyone logs today shows the Yesterday card with the real count (check it against SQL for Dec 28), and a shot exists.
- A qa account with zero friends shows no card.
- A friend with friends_can_view_summary=false is neither counted nor shown.
- VoiceOver reads "Yesterday, 3 of 4 hit their goal" as one element. The avatar buttons are labelled "{name}, hit goal".

## Notes log
- 2026-12-29 03:12 design_scout: filed (social motivation without spam, morning empty state).
- 2026-12-29 03:15 design_scout: s149 card and sheet pass, design accepts. The overlap order with badges visible is good.
- 2026-12-29 05:53 verifier: DONE. Demo /social in a fresh profile: the card aria is "Yesterday, 2 of 4 hit their goal", with avatar buttons "Sam Carter, hit goal" and "You, hit goal". SQL for Dec 28: appreview 96 and sam 96 against goal 90 hit; priya 48 and marcus 72 didn't, so 2 of 4 matches. qa-verifier-6 (0 friends) shows no card.
