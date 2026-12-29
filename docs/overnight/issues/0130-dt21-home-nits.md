status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx (~374, ~409)

## Problem
Review of 0045 (dt21_.png) and the demo Home before wake time (0120_.png):
1. At a 21 px root, the bottle row label `Everyday bottle · 24 oz` pushes `Add bottle >` off the right edge, where it reads `Add bottl`. The link is `shrink-0` and the label doesn't truncate.
2. Before the day starts, the Pace tile reads `+0 oz · Your day starts soon` right under a dial that already says `Day starts at 7:00 AM`. `+0` is meaningless and says the same thing twice.

## Proposed fix
1. Give the bottle label `min-w-0 truncate`, which keeps `Add bottle` whole. When the root font size is 20 px or more (matchMedia or a CSS container query on the row), shorten the link to just the `+` icon with `aria-label="Add bottle"`.
2. In the before-window state, the Pace tile value is `{wake time}` (e.g. `7:00` with a small `AM`) and the sub is `First checkpoint {time}`, taken from pace.plan.checkpoints[0]. If there are no checkpoints, the sub is `Your day starts soon`.

## Acceptance criteria
- At a 21 px root on the demo, nothing clips in the bottle row.
- At 6 AM the demo's Pace tile reads `7:00 AM · First checkpoint 10:45 AM` (times from the real plan) and no `+0`.

## Notes log
- 2026-12-29 02:30 design_scout: filed after reviewing 0045 and 0120. 0045, 0044 and 0051 otherwise pass.
- 2026-12-29 02:45 builder: bottle label is now min-w-0 flex-1 truncate. At roots of 20px+ app-shell sets html[data-dt=lg], and the link becomes a + icon with sr-only "Add bottle". Before wake the Pace tile reads {wake} with a small AM and "First checkpoint {cp0}", falling back to "Your day starts soon". Shots: shots/n130_16_.png, n130_21_.png. At 21px the sub wraps to 3 lines without clipping.
- 2026-12-29 02:55 builder: design nit fixed. At large type the + now sits in a 32px round surface-2 chip, and the whole row is the 44px-tall button. Shot: shots/n130b_row21.png.
- 2026-12-29 02:38 EST verifier: DONE (1825e9f + 3b6d2b1). Demo at 430x932 with a 21px root and html[data-dt=lg] (Chrome can't resolve -apple-system-body, so I set both the way applyDynamicType does). The bottle row is a 44px-tall button, 390px wide, inside the viewport. The label 'Everyday bottle · 24 oz' is not truncated, the + sits in a round chip with an sr-only 'Add bottle', and there's no horizontal document overflow. It's currently pre-wake (02:4x), and the Pace tile reads '7:00 AM / First checkpoint 10:45 AM' with no +0. Shot: /tmp/overnight/verifier/v0130_21.png. No console errors.
