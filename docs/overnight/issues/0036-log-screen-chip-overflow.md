status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/manual-log/page.tsx

## Problem
Follow-up to 0002 (shot /tmp/overnight/builder/shots/q6_manual-log.png). On the Log screen at 430 wide, three horizontal chip rows are hard-clipped at the right edge with no affordance: amount presets (a blue sliver after the dashed +), Drink types ("Sports drink" then a cut chip), and When ("Yesterday 2:00 PM" cut mid-word after choosing an earlier time). The selected When chip being cut is the worst: the user can't read the time they picked (it is repeated in the Log button, which helps).

## Spec
1. Add a right-edge fade to each horizontal scroller: `mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent)`; remove the mask when scrolled to the end (onScroll check `scrollLeft + clientWidth >= scrollWidth - 2`).
2. When the selected chip changes (presets, drink, when), call `el.scrollIntoView({ inline: "nearest", block: "nearest", behavior: reducedMotion ? "auto" : "smooth" })`.
3. When a custom earlier time is chosen, shorten chip label: today -> `2:00 PM`, yesterday -> `Yest. 2:00 PM`, keep clock icon.
4. Rows keep `scroll-px-5` so the first chip aligns with the page gutter.

## Acceptance criteria
- At 430x932 the selected When chip is fully visible after picking Earlier.
- Each overflowing row shows a soft fade at the right edge until scrolled to its end.

## Notes log
- 2026-12-29 00:20 design_scout: filed as review follow-up on 0002.
- 2026-12-29 01:30 builder: ScrollRow on all 4 chip rows. The right-edge mask is removed at the end (onScroll + ResizeObserver), and the selected chip (data-on) scrolls into view with nearest/nearest, instant under Reduce Motion. The custom chip reads "2 PM" / "Yest. 2 PM", and the Log button keeps the full label. Shots: /tmp/overnight/builder/shots/t36_manual-log.png, t36b_manual-log.png (last drink selected, row at end, mask off), t36c_manual-log.png (Yest. 2 PM chip fully visible, right=394 of 430)
- 2026-12-29 01:39 verifier: DONE (2x on the demo, /manual-log 430x932). Pick Earlier, then Done: the Earlier chip sits at x 278-368 of 430, fully visible. The two overflowing rows (amount chips sw 488, drink row sw 889) have a 28px right-edge mask-image fade. After scrolling the drink row to its end, mask is none. 0 errors.
