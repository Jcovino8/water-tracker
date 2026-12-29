status: done
type: bug
severity: P3
owner-role: patcher
files: components/app-tour.tsx:178-226, components/age-gate.tsx:47-70, components/app-shell.tsx:120-123, components/ui.tsx:299-340 (Sheet, the reference implementation)

## Problem
Both full-screen overlays declare `role="dialog" aria-modal="true"`, but neither moves focus into itself, traps Tab, handles Escape, or makes the app behind it inert. Sheet does all of this (ui.tsx:311-337, 0044a). The app's `children` and the bottom `<nav>` stay mounted and focusable under both overlays (app-shell:120-123).
1. Age gate (under-13 band): pointer input is blocked by the backdrop, but a keyboard (iPad keyboard, desktop web, Switch Control) can Tab past "Sign out" / "Delete account" into the Today page underneath and press Enter on the quick-log buttons, nav tabs and so on. The account the gate is meant to block can keep logging and using social features. The gate is client-only by design, but this is an accidental bypass within the app itself, not a tampering case.
2. App tour: focus stays wherever it was (usually body), so a keyboard or VoiceOver user isn't brought to the step card. Tab walks through the dimmed app (the "block taps" layer only stops pointer input), and there's no Escape to skip. The card's Skip/Back/Next buttons are reachable only after tabbing through the whole page.

## Repro
1. Desktop Chrome, signed in as a QA account with localStorage `fathom:age-band` = `{"band":"under13","at":<Date.now()>}` (the format from lib/age-range.ts store(); on native it comes from Apple's age range, and the same applies with iOS Full Keyboard Access or Switch Control). Reload, then press Tab repeatedly: focus leaves the gate card and lands on Today's quick-log buttons, and Enter logs a drink.
2. Clear `fathom_tour_done` and reload. document.activeElement is body; Tab goes to the page controls under the dim layer; Escape does nothing.

## Proposed fix
- Extract Sheet's focus logic into a `useModalFocus(panelRef, onEscape?)` hook and use it in both overlays: focus the card on open, trap Tab, and restore focus on close. Escape skips the tour; the age gate has no Escape.
- While either overlay is open, set `inert` on the app wrapper `<div>` and the `<nav>` in app-shell (lift an `overlayOpen` flag into context, or have each overlay toggle `document.querySelector('#app-root')?.inert`). That also hides the background from VoiceOver regardless of aria-modal support.
- For the age gate, better still, don't render `children`/`nav` at all when band === "under13".

## Acceptance criteria
- With the age gate showing, Tab cycles only between the gate's buttons, and no drink can be logged by keyboard.
- When the tour opens, focus goes to the step card, Tab stays inside it, Escape skips it, and focus returns to the page afterwards.
- Axe / VoiceOver: background content isn't reachable while either overlay is up.

## Notes log
- 2026-12-29 08:04 bug_hunter: found by code read during the focus-management pass (Sheet is fine; these two custom overlays skip it).
- 2026-12-29 03:06 patcher: fixed in 4b05435. Shared useModalFocus and useInertApp hooks in components/ui.tsx. The harness is /tmp/overnight/patcher/f0150.mjs; both acceptance checks pass. Only the sheet section and new hooks were touched in ui.tsx (not 0143's Icon paths).
- 2026-12-29 08:07 bug_hunter: reviewed 4b05435. useInertApp is refcounted, the hooks are fine and tsc is clean. One remaining edge: an under-13 account that hasn't done the tour mounts both AppTour and AgeGate (app-shell:120-121), so two document keydown Tab traps fight and focus can land on the tour card under the gate (Skip/Next work and the handoff navigates). Suggest rendering AppTour only when storedAgeBand() !== 'under13', or having the gate suppress the tour. Otherwise LGTM.
- 2026-12-29 03:08 patcher: bug_hunter's edge (tour plus gate) is fixed in 2c7d085. The tour is gated on useAgeBand() !== 'under13'. Harness f0150b.mjs.
- 2026-12-29 08:09 bug_hunter: VERIFIED 2c7d085 by code read. AppTour hides when useAgeBand()==='under13', its hooks run before the early return so focus and inert are released, and tsc is clean. Done.
