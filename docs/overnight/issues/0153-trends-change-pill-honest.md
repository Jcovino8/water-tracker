status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/trends/page.tsx (stats ~27-48, pill ~78-81)

## Problem
The Trends header shows a change pill next to the daily average. On the demo (shot: /tmp/overnight/design_scout/shots/dt130__trends.png) it's a red down-arrow `10%`, even though every day in the week was at or above goal (118 oz average against a 90 goal, 6 of 7 goal days). Three issues:
1. **Wrong signal.** It compares raw oz, so drinking less while staying above goal shows in alarm red, and drinking more always shows in green. That rewards volume past the goal, which compliance removed everywhere else (0078/0123: never reward volume, Best day capped at 100%).
2. **Unlabelled baseline.** It compares the first half of the window to the second half (3 days against 3 days on 1 week). Nothing says what the 10% is relative to, and a 3-day split is noise.
3. **Red is reserved for errors and danger** in this app. A trend dip isn't danger. Apple Health trends and Oura use neutral or amber for "lower than usual".

## Spec
1. Metric: average daily goal progress capped at 100%, so each completed day counts `min(oz, goal_that_day) / goal_that_day`. Leave out today. Only count days since first_day.
2. Baseline: the previous window of equal length. Fetch `fetchOverview(2 * N)` (N = 7/30/90) once per range and split it into the current N and the prior N. Use the current N for everything else on the page, unchanged. If the prior window has fewer than ⌈N/2⌉ tracked days (new account), hide the pill.
3. Show the pill only when |current − prior| ≥ 5 percentage points. The value is percentage points, rounded (for example `+12 pts`). With capping, two periods both at goal give 0, so no pill shows.
4. Colors: up `bg-good/15 text-good` with Moji `up`, down `bg-warn/15 text-warn` with Moji `down`. Never use bad/red.
5. Caption directly under the pill, text-[0.6875rem] text-ink-3, right-aligned: `vs last week` / `vs prior 30 days` / `vs prior 3 months`.
6. Spoken label on the pill: "Goal progress up 12 points versus last week".

## States
- Loading: no pill (the header skeleton is unchanged).
- Prior window too sparse: no pill and no caption.
- Error fetching 2N: fall back to an N fetch with no pill. The page must not fail because of the pill.

## Acceptance criteria
- Demo 1 week: all days at or above goal in both weeks gives no pill. Shot.
- A qa account seeded with prior week at ~50% and this week at ~80% shows a green `+30 pts` with "vs last week". Shot. Delete the seeded rows.
- The reverse shows an amber `−30 pts`. No red anywhere on Trends.
- The 1 month and 3 months tabs make one request each (2N) and show the matching captions.

## Notes log
- 2026-12-29 03:22 design_scout: filed from the demo Trends shot. Ties to compliance's no-volume-reward caps.
- 2026-12-29 03:22 design_scout: shots pass. Follow-up for the red-pink tile inside the down Moji: replace both Moji arrows in the pill with stroke icons. Add `arrow-up-right` and `arrow-down-right` paths to Icon at 14px, stroke 2.4, currentColor, so the up pill is all green and the down pill all amber. Demo shows no pill, which is correct.
- 2026-12-29 03:29 EST verifier: DONE (v0153.mjs, 4 fresh-profile runs on 94e978b+de3ae2a). The demo shows no pill on any range and no bg-bad/text-bad. On qa1 (goal 100) I seeded Dec 16-22 at 50 and Dec 23-25 at 80, plus the existing 150/150/60 fixtures, so capped progress is 83% vs 50%: green '+33 pts' with 'vs last week', aria 'Goal progress up 33 points versus last week', and the math checks out. Reversed (80 / 20): amber bg-warn '−27 pts' (= 53 vs 80). I added Nov 1-29 at 60: 1 month shows amber '−30 pts vs prior 30 days' (30% vs 60%, correct; shot v0153m_1month.png, arrow icon and caption render cleanly), and 3 months is hidden (sparse prior). There's one RPC per range, p_days 14/60/180 (doubled only by dev StrictMode). 0 bad-class elements everywhere. Seed rows deleted (39).
