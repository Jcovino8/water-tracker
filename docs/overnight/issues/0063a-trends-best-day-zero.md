status: review
type: bug
severity: P3
owner-role: patcher
files: app/(app)/trends/page.tsx:35,89-91, app/(app)/level/page.tsx:59

## Problem
When nothing was logged in the selected range, the Best card reads "0 oz · Best · Dec 23". `best` is reduced starting from days[0], so with all-zero days the first day of the range is shown as the best day.

## Repro
As qa-bug_hunter-1 (no entries this week), open /trends with 1 Week selected. The Best card shows 0 oz with the date of the first day in the range (screenshot /tmp/overnight/bug_hunter/sw2/in_trends.png).

## Proposed fix
If `stats.best.oz === 0`, render the label as "Best day" with a dash (or hide the date): `{stats.best.oz > 0 ? \`Best · ${fmtDay(...)}\` : "Best day"}`, and show "–" instead of 0.

## Acceptance criteria
- An empty range shows no date on the Best card.
- A range with data is unchanged.

## Notes log
- 2026-12-29 bug_hunter: filed from the headless sweep.
- 2026-12-29 bug_hunter: a related small copy fix. On /level, the stat label reads "From 0 tapped" (level/page.tsx:59 `From {fmtOz(tapOz)} tapped`) and is missing the unit. Change it to `From {fmtOz(tapOz)} oz tapped`.
