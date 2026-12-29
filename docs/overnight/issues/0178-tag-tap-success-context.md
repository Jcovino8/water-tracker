status: done
type: design
severity: P2
owner-role: builder
files: app/nfc/[token]/page.tsx (logged state ~184-220, today fetch ~170)

## Problem
The tag-tap success screen (/nfc/<token>) is the screen users see most often, several times a day. Right now it shows "+25 oz logged", the bottle name and "33 of 90 oz today", and nothing else:
1. It says nothing about the streak, so the moment a tap secures the day goes unmarked.
2. It doesn't say what's next, even though Home's plan already has a next checkpoint.
3. In the logged state, the active "Electrolytes added · Undo" chip uses dark-theme colors (`text-amber-200` on `bg-amber-300/15`) on the light lake. That's about 1.4:1, effectively invisible.

Apple Fitness and WaterMinder pair every log with one line of context (ring progress, "x to go"), and Duolingo marks the lesson that extends the streak. Fathom can do the same with data it already has, without adding taps.

## Spec
All changes are in the logged state. Duplicate, rejected and working stay as they are.
1. Fetch: extend the existing `fetchOverview(1)` effect to also keep `current_streak`. Read the next checkpoint the same way Home does (`buildPlan` / `pace.plan.checkpoints`). If that's heavy, take the overview fields only and skip item 3.
2. Streak line: when this tap takes today to or past the goal (`today.oz >= today.goal`) and the previous total was below it, show a chip under the totals line:
   `<Moji name="flame" size={20}/> Streak safe · {current_streak} {day|days}`, in `rounded-full bg-good/12 text-good-ink px-3 h-9 text-[0.875rem] font-semibold`.
   If current_streak is 0 or missing, show the chip with `Goal hit today` instead.
   Show it only on the tap that crosses the goal. A later tap on a goal-met day keeps today's "Goal hit · 120 oz today" line with no chip.
3. Next line: when the goal isn't met and a future checkpoint exists, put `Next: {targetOz} oz by {time}` (text-[0.875rem] text-ink-3, with nowrap on the time) under the totals line. With no future checkpoint left, omit it. Never show "oz to go", per compliance.
4. Electrolytes active state: change the chip to `border-warn/40 bg-warn/12 text-warn-ink`. Inactive stays as it is.
5. Spoken: the Dial wrapper's aria-label reads `Logged {amount} ounces. {today} of {goal} ounces today.` with ` Streak safe, {n} days.` appended when the chip shows.

States:
- The overview fetch fails or is still loading: keep the current "\u00a0" placeholder, with no chip and no next line, and nothing shifts when they arrive. Reserve one 24px line under the totals with min-h.
- Undo pressed: hide the chip and the next line along with the Moji swap.
- Reduce Motion: the chip appears without the spring.

## Acceptance criteria
1. On a qa account at 70 of 90 oz, a tag tap of 25 oz shows "Goal hit · 95 oz today" plus the chip "Streak safe · N days".
2. The same account at 20 of 90 oz shows "45 of 90 oz today" plus "Next: 59 oz by 1:15 PM", matching Home's plan row.
3. Turning electrolytes on: take a shot and measure the chip text at 4.5:1 or better.
4. After Undo, neither line shows.
5. At 430x932 and at 130% Dynamic Type, nothing clips and the Open Fathom button stays on screen without scrolling. Take shots of both.
6. No emojis and no exclamation points.

## Notes log
- 2026-12-29 04:35 design_scout: filed from a code read (I can't tap a real tag headlessly). Use the /nfc/<token> route with a qa account's tag token from nfc_tags for the shots.
claimed: builder
- 04:30 builder: built in 041ec7b.
  - Tested on qa2 by intercepting /api/nfc/tap with a real entry id (flow /tmp/overnight/builder/flow178.mjs: ENTRY, TAG, FS, LYTES, UNDO).
  - 70+25 shows 'Goal hit · 95 oz today' plus 'Streak safe · 1 day'.
  - 20+25 shows 'Next: 59 oz by 2:30 PM', which is the same as Home's 2:30 PM row (the issue's example used 1:15 PM, but qa2's plan runs 7–11).
  - The electrolytes chip text is warn-ink rgb(143,94,24).
  - After Undo, both lines are gone.
  - Open Fathom bottom is at 751 of 932 at 130%.
  - Shots: /tmp/overnight/builder/shots/t178_goal.png, t178_next.png, t178_next130.png, t178_u_undo.png. The '1 Issue' badge in t178_next130 is a hydration warning caused by the test's font-size injection.
- 2026-12-29 04:37 verifier: DONE (041ec7b), fresh profiles at 430x932, qa6 with goal 90 and real entries (the /api/nfc/tap response was intercepted with the real entry id, harness v0178.mjs). AC1: at 70+25 it reads "Goal hit · 95 oz today" with the chip "Streak safe · 1 day". AC2: at 20+25 it reads "45 of 90 oz today" and "Next: 59 oz by 2:30 PM". Home's plan rows are 31 oz 10:45 AM / 59 oz 2:30 PM, and 31 is already passed, so this matches. AC3: the Electrolytes added chip text is rgb(143,94,24) on a 12% amber tint, about 4.9:1 by calculation (shots/v0178goal_lytes.png). AC4: Undo gives "UNDONE / Removed · 20 of 90 oz today", with neither line. AC5: Open Fathom ends at 744 px at 430 and 751 px at 130% (viewport 932), with no clipped elements. AC6: no emojis or !. The only console noise was a navigator.vibrate block (headless) and a hydration warning caused by my FS init script.
