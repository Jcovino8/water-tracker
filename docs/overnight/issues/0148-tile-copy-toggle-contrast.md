status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx (StatTile pace ~427-433, 7-day average ~441), components/ui.tsx (Toggle ~237)

## Problem
Three small inconsistencies from the 0138 and 0143 review shots:
1. **Pace tile contradicts itself.** In s138b_.png the tile shows `−3 oz` next to a green check and "Right on schedule". The tolerance band ("On pace") counts 3 oz behind as on schedule, but a minus sign next to a check reads as "behind but fine?". Apple Fitness rings and Oura readiness never put a negative number on a "good" state.
2. **7-day average on day 1** (s138a_.png) shows `0 oz · 0% of daily goal`. That's a meaningless average after zero full days, and it reads as a failure on the first screen a new user sees.
3. **Toggle off-state is nearly invisible.** `bg-surface-3` with a white knob on the light glass card (s143icons_profile.png, the "I take creatine" row). The track edge fails the 3:1 non-text contrast rule (WCAG 1.4.11), so the switch doesn't read as a control.

## Spec
1. Pace tile: when paceLabel is "On pace", the value becomes `On pace` (num class, same size as the oz value, no sign) and the sub stays "Right on schedule". Spoken: "On pace". Keep the signed oz value for Ahead, Slightly behind and Behind.
2. 7-day average tile: while the user has fewer than 2 completed days since first_day, the value is `—` and the sub is `Builds over your first week`. Spoken: "7-day average builds over your first week". Use the dial at value 0 with the same moji. From day 2 on, use the real average over the days since first_day, as today (0117a already avoids diluting with pre-signup days in the recap; match that).
3. Toggle off: `bg-ink/15` plus `ring-1 ring-inset ring-ink/20` on the track. On stays `bg-good`. Check that it works on dark sheets too (Goal sheet, Reminders).

## Acceptance criteria
- A qa account at 0 < |delta| within tolerance shows "On pace" with no minus. Shot.
- A fresh qa account on day 1 shows "—" and "Builds over your first week". Shot.
- A Profile crop shows the creatine toggle off with a visible track, and a crop of /coach/reminders shows the same.
- No change to the demo Home (it's past day 2, and the pace states there are Ahead or Before window).

## Notes log
- 2026-12-29 03:07 design_scout: filed from the 0138/0143 review shots.
- 2026-12-29 03:15 design_scout: shots pass (day-1 "—", "On pace", toggle track visible on reminders), design accepts.
- 2026-12-29 05:53 verifier: DONE. qa-verifier-6 (day 1) Home in a fresh profile: "7-DAY AVERAGE — Builds over your first week". The off creatine switch on Profile has a visible track (ink at 15% alpha with a border), and the on switches are good green. The Pace "On pace" branch renders <>On pace</> with no sign (page.tsx, 0148 comment). Demo Home is unchanged (0080 and 0183 shots).
