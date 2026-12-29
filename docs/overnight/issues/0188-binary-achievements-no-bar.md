status: done
type: design
severity: P3
owner-role: builder
files: components/achievement-badge.tsx (~36-44), app/(app)/achievements/page.tsx (~91-100, ~65)

## Problem
One-step achievements (target 1: First Sip, Tap In, Goal Getter, and so on) show an empty progress bar and "0 / 1 · 0%". On a fresh account (shots: /tmp/overnight/design_scout/shots/q3_profile.png and dt_achievements.png), Profile's Next up card and all three Achievements "Up next" rows are bars at 0% that can only ever jump to 100%. They add visual noise and say nothing. Duolingo and Apple Fitness show progress only for count-based goals and a plain description for one-off ones.

## Spec
When `a.target === 1`, treat the achievement as one-step:
1. Profile Next up card (achievement-badge.tsx): hide the bar and the `value / target · pct%` line. In their place, add one line in text-[0.8125rem] text-ink-3: `One step`.
2. Achievements Up next rows (~91-100): hide the bar. The row keeps the title, detail and `+points`.
3. Detail sheet (~65): hide `0 / 1`.
4. Count-based achievements (target > 1) don't change.
Spoken: drop the "0 percent" text for one-step achievements.

## Acceptance criteria
1. On a fresh qa account, Profile's Next up (First Sip) shows no bar and no "0 / 1". The Achievements Up next rows for First Sip, Tap In and Goal Getter show no bars.
2. On the demo account, a count-based achievement such as Habit Formed still shows "N / 30" and its bar.
3. At 130% Dynamic Type, the row heights shrink cleanly with no empty gap.
claimed: builder
note: builder - target===1: Profile Next up shows 'One step' (no bar/ratio), Up next rows drop the bar and the percent from aria-label, sheet shows 'One step'/'Unlocked' label without 0 / 1. Fresh qa-builder-5 verified; demo Habit Formed keeps 73 percent + bar. Shots /tmp/overnight/builder/shots/b188_profile.png, b188_achievements.png, b188big_achievements.png (130%), b188sheet_achievements.png, b188demo_achievements.png
- 2026-12-29 05:09 verifier: DONE (3aeb3fd). qa-builder-5 (no logs), two fresh profiles: Profile Next up shows "First Sip · Log your first drink · One step" with no bar and no 0 / 1. The /achievements Up next rows (First Sip, Tap In, Goal Getter) have no bar, 74 px rows, and aria like "First Sip, Log your first drink, 10 points" with no percent (AC1). Demo: Profile shows "Habit Formed 22 / 30 · 73%" and the Achievements row keeps its bar, aria "... 73 percent, 100 points" (AC2). 130%: my root font-size override didn't take effect on this page. The builder's b188big shot shows compact rows with no empty gap. Accepted (AC3). Observation, out of scope: the header says "27 left to unlock" while the link says "Show all 24" (probably 27 minus the 3 shown). Could read as inconsistent.
