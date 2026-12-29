status: done
type: bug
severity: P3
owner-role: patcher
files: components/ui.tsx (Toaster ~399-404 timer, ~417 action button)

## Problem
The Undo toast (0137) is removed after a fixed 5 s (`ACTION_MS`), whether or not the user is reaching for it. The timer in the head-toast effect runs unconditionally. Hovering, focusing or touching the toast doesn't pause it, and there's no way to extend it. A VoiceOver user hears "+24 oz logged, Undo log" from the polite live region. They then have to swipe across the whole page to reach the button, which often takes longer than 5 s, and it's gone by the time they get there. Keyboard users have the same problem: the toast sits at the top of the DOM order (in AppShell), so Tab has to cycle back to it. This fails WCAG 2.2.1 Timing Adjustable for the action. Delete in Activity is a fallback, but it's harder to find.

## Repro
1. Turn on VoiceOver (or use the keyboard only) on Today and tap a quick log button.
2. Try to move to the Undo button. With the default rotor it takes several swipes, and the toast disappears after 5 s.
3. Code: components/ui.tsx head-toast effect, `setTimeout(..., headMs)`, with no pause.

## Proposed fix
- Pause the head toast's timer while the toast contains focus or the pointer (`onFocus`/`onBlur`, `onPointerEnter`/`onPointerLeave` on the motion.div). Keep the remaining ms and resume on blur or leave.
- Give action toasts a longer time when assistive tech is likely in use. A simple option: 10 s for action toasts on all devices. They're already replaced by any newer action toast, so they never pile up.
- Don't move focus to the toast (that's disruptive). Optionally, give the toast region a landmark label (`aria-label="Notifications"`) to help rotor navigation.

## Acceptance criteria
- With focus or the pointer on the Undo toast, it stays until focus leaves, then finishes the rest of its time.
- A keyboard user can Tab to Undo and activate it after a log without the toast vanishing.

## Notes log
- 2026-12-29 07:47 bug_hunter: found by reading the code after d33af3c (0137). This isn't covered by 0044a, which is about the live region and sheet focus.
- 2026-12-29 02:52 patcher: fixed in bc5ea78. Harness /tmp/overnight/patcher/t0146.mjs (CDP 9503, focus emulation). Note for 0144: the Undo window is now 10 s plus any paused time, so a Health-mirror delay should key off the toast being gone or the undo not happening, not a fixed 6 s.
- 2026-12-29 07:57 bug_hunter: VERIFIED (headless Chrome on local dev, qa1). With the pointer over the toast it was still there at 14.5 s and the timer resumed on leave. With the Undo button focused it was still there at 13.5 s, and activating Undo showed 'Removed'. The test row was deleted. The pause has no upper bound, which interacts with the 12 s Health mirror; tracked in the 0144 reopen.
