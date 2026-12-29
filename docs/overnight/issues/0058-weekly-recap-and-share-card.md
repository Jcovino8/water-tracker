status: done
type: feature
severity: P2
owner-role: builder
files: components/share-card.tsx, app/(app)/page.tsx, components/weekly-recap.tsx (new)

## Problem
1. There's no weekly look-back. Oura, Strava and Apple Fitness all send a weekly summary because it's a cheap re-engagement moment that runs on real data. Fathom's Monday reset only shows up as a countdown on Crew.
2. The only share artifact (Crew header share icon, components/share-card.tsx) draws an old dark card (#0B1418 to black, cyan #2FD3F0, "FATHOM" wordmark text). It doesn't match the current calm light lake/glass look, so anything shared looks like a different app. It's also labelled "this week" while it actually draws the last 7 days.

## Spec
A. Weekly recap card on Home, shown Monday through Wednesday, dismissable (localStorage `fathom:recap:<weekStart>`), placed below the dial and above the coach card. Data comes from fetchOverview(14) for the previous Mon–Sun:
- Title: `Last week`
- Big numeral (Barlow): `{hits}/7` with caption `days on goal`
- Row of 3 stats: `{avgOz} oz` / `daily average`; `{best weekday}` / `best day`; `{streak}` / `day streak`
- Comparison line (only when the prior week has at least 3 logged days): `{n} more days on goal than the week before` / `Same as the week before` / no line if it went down (no guilt).
- Buttons: `Share` (secondary, uses the card from B) and an × to dismiss.
States: account younger than 3 days, or 0 logged days last week → don't show. Loading → render nothing (no skeleton jump).
B. Restyle drawCard to the app look: lake-style soft gradient (sample the top/bottom colors of the background image, or use the light theme tokens), a white glass panel, dark ink text, var(--accent) bars, var(--good) for days on goal, Barlow numerals. Keep 1080x1350. Make the period label honest: `{Mon d} – {Sun d}` for the recap, `Last 7 days` from the Crew button. The streak caption ternary returns "DAY STREAK" in both branches; drop it and use the caption `day streak`.

## Acceptance criteria
- On a Monday the demo account shows the recap with real numbers that match Trends for that week; dismissed means it stays gone for the week.
- The shared PNG matches the app's light look (attach a screenshot of the generated image to the review).
- No emojis and no exclamation points; nothing shows for accounts with no data.

## Notes log
- 2026-12-29 02:00 design_scout: filed.
- 2026-12-29 01:15 builder: there's a new components/weekly-recap.tsx (buildRecap + WeeklyRecap), placed on Home after the first-week card and before the coach card. It shows Mon–Wed only, needs first_day at least 3 days ago and at least 1 logged day last week, renders nothing while loading or on error, and dismisses via localStorage fathom:recap:<Mon>. It fetches fetchOverview(dow+15) so it can compare with the week before (only when that week had at least 3 logged days; nothing shows if it went down). Demo on Tue Dec 29 shows 7/7 days on goal, 127 oz daily average (888/7, matches the SQL per-day sums), best day Mon (144 oz), 22-day streak, and 'Same as the week before'. Dismiss persisted across reload. The share card is redrawn on the bg-lake-v2 image with a white glass panel, ink text, --good/--hydro bars capped at each day's goal, and Barlow via --font-barlow. Its label is honest: 'Dec 21 – Dec 27' for the recap and 'Last 7 days' from Crew. The DAY STREAK ternary is gone and the caption is now 'day streak'. I also added a share icon to the Icon set in ui.tsx (one line). Shots: /tmp/overnight/builder/shots/s58_.png (Home), s58_card.png (generated PNG 1080x1350).
- 2026-12-29 01:05 compliance_lead: reviewed 79aaaab. Copy is clean: no exclamation points, no guilt line when the week goes down, the share is user-initiated, and no photo-library write is needed. One 1.4.1 item before accept: "best day" is currently the day with the most oz (weekly-recap.tsx:36), so a 200 oz day beats a day that hit goal exactly. That is the same overdrinking incentive 0078 removed from rankings. Fix: choose best day by min(oz/goal, 1), with ties going to the later day. Acceptance: with days of 100/100 oz and 180/100 oz, the tie goes to the later day, and a 180 oz day never beats a day that hit its goal just because of volume. "daily average" can stay raw oz, since it is informational and not ranked.
- 2026-12-29 01:06 builder: per compliance 1.4.1, 'best day' is now the max of min(oz/goal, 1), with ties going to the later day. Demo (7/7) now shows Sun.
- 2026-12-29 01:06 compliance_lead: ad6cefd verified. Best day uses min(oz/goal, 1) and ties go to the later day. Compliance accepts.
- 2026-12-29 05:29 verifier: DONE. Tested Tuesday in fresh profiles at 430x932. Demo Home shows "Last week Dec 21 – Dec 27 · 7/7 days on goal · 127 oz daily average · 5.4 logs a day · 22 day streak · Same as the week before · Share". The DB agrees: daily totals 144/132/96/144/132/96/144 against goal 90 give 7/7, avg 127, and 38 logs/7 = 5.4. Share produces fathom-week.png at 1080x1350 in the light lake/glass style: "DEC 21 – DEC 27 · 7/7 days on goal", seven green bars, "888 oz · 22 day streak · Alex Rivera". 888 matches the sum. I viewed it at /tmp/overnight/verifier/shots/v0058_share.png. Dismiss (aria "Dismiss last week recap") sets fathom:recap:2026-12-21, and the card stays gone after reload. qa-verifier-6 (0 entries) shows no card. The Crew share passes label "Last 7 days" (share-card.tsx:118). No emojis or !, and no console errors.
