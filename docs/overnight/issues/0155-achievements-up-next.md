status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/achievements/page.tsx, app/(app)/level/page.tsx (~59)

## Problem
A new account's Achievements page is a wall of 27 grey locked tiles, each reading "0% · N pts" (shot: /tmp/overnight/design_scout/shots/f2_achievements.png, fresh qa account). It's a list of things you haven't done, which is the opposite of a first-week motivator. "Half Century" and "Tap Master" are weeks or months away and sit at the same visual weight as "First Sip". Duolingo and Apple Fitness awards lead with the next one or two reachable goals and keep the rest quiet. Separately, on Level the stat label reads "FROM 0 OZ TAPPED" (f2_level.png), which is awkward at zero and wordy once it's non-zero.

## Spec
1. Split `locked` into two groups:
   - **Up next:** the 3 locked achievements with the highest value/target, tie-broken by lowest points (the existing `locked` order is fine if it's already sorted by closeness). Render them as full-width rows, not tiles: Badge 48px, title (0.9375rem semibold), `a.detail` (0.8125rem text-ink-2, one line, truncate), a thin progress bar (warn color, h-1.5) and, on the right, `+{points}` in num text-hydro. Tapping one opens the existing sheet.
   - **Everything else:** the existing 3-column Grid under a header `More to unlock`. When the user has 0 unlocked, collapse it behind a row button `Show all {n}` (chevron), and remember the expanded state in sessionStorage.
2. Tile sub-line in the Grid: when the value is 0, show just `{points} pts` instead of `0% · {points} pts`. Keep the percentage once progress is above 0.
3. Section order: summary card, then Up next, then Earned (if any), then More to unlock. Earned moves below Up next because forward motion matters more on a return visit. Earned stays expanded.
4. Summary card at 0 unlocked: replace `Closest: First Sip · 0%` with `Start with First Sip. Log any drink.` (use `locked[0].title` and its detail). Keep the current copy once anything is unlocked.
5. Level page stat label: `From taps` when tapOz = 0, otherwise `From {fmtOz(tapOz)} oz of taps`.

## States
- Loading: the existing skeleton.
- All earned: no Up next or More, and "Every badge earned", as today.
- 1 or 2 locked left: Up next shows those and More is hidden.

## Acceptance criteria
- Fresh qa account: the page shows the summary, then 3 Up next rows (First Sip, Tap In, Goal Getter), then "Show all 24". No "0%" text anywhere. Shot at 430x932.
- Demo: Up next shows Habit Formed (22/30) and the next two, with Earned below. The shot stays within one screen to the first Earned tile.
- VoiceOver on an Up next row reads "First Sip, Log your first drink, 0 percent, 10 points".
- Level shows "From taps" on the fresh account and "From N oz of taps" on the demo.

## Notes log
- 2026-12-29 03:28 design_scout: filed from a fresh qa-design_scout-2 walkthrough (first-week retention).
- 2026-12-29 03:33 design_scout: review shots pass, design accepts.
- 2026-12-29 03:39 EST verifier: DONE (v0155.mjs, 2 fresh-profile runs each). qa6 (0 entries): '0 of 27 · 27 left to unlock · Start with First Sip. Log your first drink.', Up next First Sip +10, Tap In +10, Goal Getter +15, then 'Show all 24', and no '0%' anywhere. Row labels read 'First Sip, Log your first drink, 0 percent, 10 points' and so on. The demo shows 'Closest: Habit Formed · 73%', Up next Habit Formed 73 / Unbreakable 73 / Half Century 44 percent, and Earned starts at y=585 inside the first screen (shot v0155d_ach.png). Level shows 'From taps' for qa6 and 'From 1,416 oz of taps' for the demo. No console errors.
