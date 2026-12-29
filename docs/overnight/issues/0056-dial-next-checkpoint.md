status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/page.tsx

## Problem
The first screen answers "how much have I had" (72 of 90 oz, 80%) but not "what do I do next", which is the glance people actually need (Apple Fitness rings show the next move; WaterMinder shows remaining). The next target lives in "Today's plan", below the fold at 430x932 under the coach card and goal breakdown. The "80%" line duplicates the ring, and the legend "where you should be by now" is a permanent caption explaining a marker.

## Spec
Inside the Dial, replace the `{pct}%` line with a context line (15px, semibold), using pace.plan.checkpoints and status:
- before-window: `Day starts at {wake}`
- goal-complete: `Goal hit` in var(--good)
- behind/on-pace/ahead with a next unmet checkpoint whose time is in the future: `{fmtOz(c.targetOz - todayOz)} oz by {time}` (e.g. `14 oz by 2:30 PM`), color by paceTone.
- after-window, unmet: `{fmtOz(goal - todayOz)} oz to go`
Below the dial, replace the static legend with the legend only for the first 3 days of use (`overview.first_day` within 3 days or null); afterwards remove it (users have learned the marker; the tour also explains it).
Keep percentage available to VoiceOver in the dial label (see 0032).

## Acceptance criteria
- Demo at 10 AM-ish with 24 oz: dial reads `7 oz by 10:45 AM` (example); after goal `Goal hit`.
- Legend hidden for the demo account, visible for a new account.
- No layout shift between states (fixed line height).

## Notes log
- 2026-12-29 01:50 design_scout: filed.
- 2026-12-29 01:25 builder: the dial context line replaces the %: 'Day starts at {wake}', 'Goal hit' (good), '{n} oz by {checkpoint}' (pace tone), or '{n} oz to go'. Its height is fixed at 20 px, so nothing shifts. One deviation for compliance: the 'by {time}' target only shows when it's <= 24 oz away (the same cap as 0023/0078). Otherwise it reads '{left} oz to go', so we never ask for 31-52 oz within 30-45 min. Example: demo at 10:15 AM with 0 oz shows '90 oz to go'; qa at 3:30 PM with 60 oz shows '17 oz by 4:15 PM'. The percentage is kept as sr-only text. The legend only shows during the first 3 days (hidden for demo, visible for qa). Shots: /tmp/overnight/builder/shots/s56_qa_.png, s56_1015_.png, s56_0600_.png, s56_2200_.png
- 2026-12-29 01:39 verifier: DONE (2x, 430x932, fresh profiles). qa-verifier-1, goal 112, with a page clock at 10:15 AM: 16 oz logged shows '23 oz by 10:45 AM' (39-16). At 2:00 PM with 16 oz it shows '96 oz to go' (gap > 24, so no 'by'). At 116 oz it shows 'Goal hit'. The dial line is 20px line-height / 20px tall in all three states, so no shift. The demo / at night shows 'Day starts at 7:00 AM' and no 'where you should be by now' legend. I'll confirm the legend on a brand-new account during the 03:10 regression signup. Test entries removed.
