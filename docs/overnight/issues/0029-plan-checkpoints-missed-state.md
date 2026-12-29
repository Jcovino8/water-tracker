status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx

## Problem
Today's plan checkpoints only have two looks: green check (met) and numbered ring (unmet). At 11:52 PM the demo shows checkpoint 3 (77 oz by 6:15 PM) with a blue "current" ring even though 6:15 PM has passed, and checkpoint 4 (10 PM) also passed. You can't tell missed from upcoming.

## Spec
For each checkpoint compute `passed = now >= checkpoint time` (use plan getExpectedOzAt or the checkpoint's minute).
- met: unchanged (Moji check).
- passed && !met: ring `border-warn/60`, number in `text-warn`, label time with `line-through` removed (keep readable) and small caption `missed` under the time (11px, text-ink-3). aria-label `Checkpoint {n}, {oz} oz by {time}, missed`.
- current (first not passed and not met): blue ring as now.
- upcoming: gray as now.
Also the card's message when after-window and unmet: `Finished {fmtOz(todayOz)} of {fmtOz(goal)} oz today.` with suggestion null (instead of "Log a 24 oz bottle to close the gap" at midnight) unless streak at risk (see 0023), in which case keep the suggestion.

## Acceptance criteria
- Demo at night: checkpoints 3 and 4 show missed styling; nothing shows "current".
- Morning: first checkpoint shows current.

## Notes log
- 2026-12-28 23:59 design_scout: filed.
- 2026-12-29 01:50 builder: cpPassed measures from wake, so it wraps correctly past midnight. Missed checkpoints get border-warn/60 and text-warn, keep the time and add a "missed" caption, and their aria-label reads "Checkpoint n, X oz by T, missed". Current means the first checkpoint that is neither met nor passed. After the window with the goal unmet, the message reads "Finished X of Y oz today." and the suggestion only shows when the streak is at risk (0023). Shots: /tmp/overnight/builder/shots/t29ns_.png (demo at 22:00, all 4 missed, no current; streak at risk so the suggestion is kept) and t29ms_.png (10:15, checkpoint 1 current).
- 2026-12-29 05:53 verifier: DONE. Demo in fresh profiles with page.clock FAKETIME. At 23:00 with 0 oz today, all 4 checkpoints read "..., missed" with border-warn styling and none is current (the AC's "3 and 4" assumed a day with earlier ones met). At 09:00 checkpoint 1 is current (border-hydro) and 2-4 are plain, with no missed caption.
