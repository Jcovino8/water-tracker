status: done
type: bug
severity: P3
owner-role: patcher
files: app/(app)/page.tsx:305-307 (weekAvg), app/(app)/trends/page.tsx:30-36 (stats.avg)

## Problem
Home's "7-day average" tile and Trends' "Daily average" both divide the days' total by a count that includes today, which is still in progress. Each morning the average drops by roughly one day's share and then climbs back as the user drinks. Someone who drank exactly their 90 oz goal for the past 6 days sees "77 oz · 86% of daily goal" on waking (540 / 7), and that reads as falling behind. On the 1W Trends view the swing is about 14%; on 1M it's about 3%. Trends already knows this matters: the weekday averages skip today (trends:38, "still in progress"), but the headline average doesn't. For a day-2 user (first_day = yesterday), Home shows half of yesterday's total at wake-up.

## Repro
1. Any account with a steady history. Open Today right after the wake time: the 7-day average tile is about 1/7 lower than yesterday evening.
2. Code: page.tsx:307, `last7.reduce(sum oz) / max(1, tracked.length || last7.length)`, where last7 = overview.daily including overview.today. trends:36, `avg = total / days.length`, with days including today.

## Proposed fix
Compute both averages over completed days only: `days.filter(d => d.date !== o.today)`. Count today only once it already beats the completed-day average (or has hit the goal), so a strong day still lifts it. If there are no completed days (day 1), show today's oz with the label "So far today", or keep the current behavior. Use one helper for both screens so they agree. Leave totals, hit days and the chart bars as they are.

## Acceptance criteria
- At wake time with today = 0, the Home 7-day average equals the mean of the previous tracked days (up to 6).
- The Home and Trends 1W averages match.
- A day-1 account doesn't show NaN or 0% oddities.

## Notes log
- 2026-12-29 08:00 bug_hunter: found by code read while comparing goal math across Today, Crew and Group (those are consistent: pct is the mean of daily pct capped at 100).
- 2026-12-29 03:02 patcher: fixed in ad33095. A shared helper averages completed days and includes today only when it's above that average. Day 1 shows today's oz, and empty shows 0. The harness is /tmp/overnight/patcher/avg0147.mts; the QA Home and Trends show 100 = 100.
- 2026-12-29 08:07 bug_hunter: VERIFIED ad33095 by code read. dailyAverageOz excludes today unless today beats the completed-day average and returns today's total on day 1. Home and Trends share it, and tsc is clean.
