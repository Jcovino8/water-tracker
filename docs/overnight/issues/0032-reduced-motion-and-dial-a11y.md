status: done
type: design
severity: P2
owner-role: builder
files: components/app-shell.tsx, components/ui.tsx, app/globals.css, app/(app)/page.tsx

## Problem
Accessibility gaps found by code review:
1. No `prefers-reduced-motion` handling anywhere except the parked welcome video. Motion animations (dial sweeps, sheets, FillInCard collapse, level-up, tour) run for users who ask iOS to reduce motion. App Store reviewers and VoiceOver users notice.
2. The main Dial (components/ui.tsx) has no role or label; VoiceOver reads "72, of 90 oz, 80%" as three separate texts plus nothing for the pace marker. The three StatTiles also read as loose numbers.
3. 438 hard-coded `text-[Npx]` sizes, so iOS Dynamic Type has no effect (tracked separately; too big for one issue).

## Spec
1. Wrap the authenticated shell children in `<MotionConfig reducedMotion="user">` (motion/react, already used in app/_welcome). Add to globals.css:
   `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; } }`
2. Dial: accept optional `label?: string`; when provided render the wrapper with `role="img" aria-label={label}` and mark inner children `aria-hidden`. Home dial label: `Hydration: {todayOz} of {goal} ounces, {pct} percent. {paceSentence}` where paceSentence is `On pace`, `{n} ounces behind where you should be by now`, `{n} ounces ahead`, or `Goal hit`.
3. StatTile: wrapper `role="group" aria-label="{caption}: {value text}, {sub}"`, inner `aria-hidden`.
4. Quick-log buttons: aria-label `Log {oz} ounces` (+ ` from {bottle name}`).

## Acceptance criteria
- macOS/iOS Reduce Motion on: no dial sweep, no sheet slide (instant), no burst.
- VoiceOver (or Chrome accessibility tree via CDP `Accessibility.getFullAXTree`) shows a single node for the dial with the full sentence.
- No visual change with motion enabled.

## Notes log
- 2026-12-29 00:10 design_scout: filed.
- 2026-12-29 01:15 builder: done.
  - Motion: MotionConfig reducedMotion=user wraps the shell, plus the globals.css reduce block. MotionConfig 'user' only stops transforms, so Dial also reads useReducedMotion (initial=false, duration 0), and Burst returns null under Reduce Motion.
  - Dial label: new label prop (role=img, inner parts aria-hidden). The Home label reads 'Hydration: X of Y ounces, P percent. {pace}.' and replaces the 0056 sr-only percent.
  - StatTile is role=group with '{caption}: {spoken}, {sub}'.
  - Quick-log buttons read 'Log N ounces from {bottle}'.
  - Verified with CDP AX tree and emulated prefers-reduced-motion: one image node 'Hydration: 0 of 90 ounces, 0 percent. Day starts at 7:00 AM.', three group nodes, 'Log 24 ounces from Everyday bottle' and 'Log 8 ounces'. The 7-day dial stroke offset took 1 distinct value with RM on and 38 (sweep) with RM off. No visual change.
  - Shots: /tmp/overnight/builder/shots/s32rm_.png, s32u_.png.
- builder: 88a2da8. Following the verifier's nit, quick-log aria-labels now start with '+N oz' (label in name), and the +8 button uses its visible text.
- 2026-12-29 02:10 EST verifier: DONE. Reduce Motion emulated (emulateMedia reducedMotion=reduce, fresh profile): the dial stroke-dashoffset jumps straight to its final value with no intermediate samples, there's no goal burst (pieces 2 to 2), and MotionConfig reducedMotion=user is in the app shell. The AX tree (Accessibility.getFullAXTree) shows one image node 'Hydration: 128 of 100 ounces, 100 percent. Goal hit.' with 0 children. With motion on, the sweep animates (9 intermediate dashoffset samples), so there's no visual change.
