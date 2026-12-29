status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/trends/page.tsx, lib/habits.ts

## Problem
Fresh account (0 logs) on Trends sees: "DAILY AVERAGE 0 oz", "BEST · DEC 22  0 oz" (a day before signup), insights "You logged on 0 of 7 days / Days with no logs drag your average down the most." and "100 oz short per day / That's about 13 extra glasses a day to close the gap." On day one this scolds a user who hasn't had a chance yet. Stats code falls back to the full 7-day window when first_day is null (`const days = since.length ? since : o.daily`).

## Spec
1. `o.first_day == null` (never logged): replace everything below the range switch with one empty-state card (glass): Moji `up`, title `Your trends start with your first drink`, body `Log today and you'll see your average, best day and streak here. After 3 days of logging, your coach starts spotting patterns.`, button `Log a drink` -> `/manual-log`. Keep the range control hidden in this state.
2. Tracked days (`since.length`) between 1 and 2: show the chart and tiles but
   - Best tile: if best.oz === 0 show `—` with label `Best day`.
   - Hide the "You logged on X of N days" insight and the "oz short per day" insight; show instead: Moji `sparkle`, title `Day {since.length} of tracking`, body `Insights appear after 3 days of logs.`
3. Chart: days before first_day render as no bar (not a 0-height bar line) and their labels at 40% opacity.
4. lib/habits.ts "logging" insight (line ~89): require `window_days` counted from first log (or skip when the account is younger than 7 days).

## Acceptance criteria
- Fresh account: single empty-state card, no zero tiles, no "short per day".
- Account with 1 day logged: tiles OK, no scolding insights, pre-signup days have no bars.
- Demo account unchanged.

## Notes log
- 2026-12-29 00:10 design_scout: filed (screenshot f1_trends).

notes (builder): No first_day → range hidden + single glass empty card (Moji up, "Log a drink" → /manual-log). 1–2 tracked days → "Day n of tracking" replaces the logged-on/oz-short insights. BarChart/MonthCalendar take firstDay: no bar/ring before it, labels at 40%. buildInsights(p,{trackedDays}) counts the logging insight from the first log and skips it under 7 days (also on the Home coach tip). Weekday strongest/weakest exclude today. Shots: /tmp/overnight/builder/shots/t30demo_trends.png t30qa_trends.png t30m_trends.png t30empty_trends.png
- 2026-12-29 02:10 EST verifier: DONE. Fresh qa-verifier-9: before the first log there's one empty card, 'Your trends start with your first drink', with no 0 oz tiles and no 'short per day'. After the first log the tiles show 24oz/0/1 and the insight 'Day 1 of tracking', with no scolding, and pre-signup days are greyed. Checked twice.
