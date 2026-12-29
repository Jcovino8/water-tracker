status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts (logWater toHealth ~364, flushOutbox ~326-331, undoEntry ~387), lib/native.ts (saveWaterToHealth 279)

## Problem
Undo on a quick log (0137) can't fully undo it on iOS when Apple Health is connected. `logWater` calls `toHealth()` right after `pushEntry` succeeds (lib/tally.ts ~367), so the `dietaryWater` sample is written before the 5 s Undo toast even appears. @capgo/capacitor-health 9.0.1 has no delete API (`rg delete node_modules/@capgo/capacitor-health/dist/esm/definitions.d.ts` finds nothing). So every undone log leaves a phantom water sample in Health, and Health totals stop matching Fathom's. The builder noted this in 0137, but it's avoidable for Undo. Undo is the main case where a user removes a log within seconds, which is exactly when a delayed write would help. Deletes from Activity later on remain a known limitation.

Secondary race (same area): `flushOutbox` iterates the snapshot returned by `readOutbox()` at loop start (~326) and pushes each item without re-checking. Say a log is queued offline, the connection comes back, the flush starts, and the user taps Undo. `undoEntry` drops the outbox copy and fires `deleteEntry`. But the loop still holds `p`, so `pushEntry(p)` can land after the delete. The drink comes back, and the Health sample is written too.

## Repro
1. In the iOS build with Health connected, tap a quick log, then tap Undo in the toast within 5 s.
2. Fathom's Today goes back down, but Health > Water still shows the sample (source Fathom).
3. For the race (code read, timing dependent): go offline, quick log, go online, and tap Undo immediately while the `online` handler's flush is running.

## Proposed fix
- Delay the Health mirror until the Undo window has closed. In `logWater`, replace the immediate `toHealth()` with a timer, `setTimeout(() => { if (!undone.has(p.id)) toHealth(); }, 6000)`, keyed by entry id. `undoEntry(id)` adds the id to `undone` or clears the timer. Do the same in flushOutbox for items synced within 6 s of their `created_at`, and for /quick and the NFC "Undo this tap" path in app/nfc/[token]/page.tsx:121. If the web view is killed inside those 6 s, one sample is lost, which is better than a phantom one.
- In flushOutbox, re-check `readOutbox().some(x => x.id === p.id)` immediately before each `pushEntry(p)`. In `undoEntry`, `await flushing` (if set) before calling `deleteEntry`, so the delete always runs after any in-flight insert.

## Acceptance criteria
- Undo within the toast window never writes a Health sample.
- A log that isn't undone is still mirrored to Health within about 6 s.
- Undo during an in-flight flush leaves no row in water_entries.

## Notes log
- 2026-12-29 07:45 bug_hunter: found by reading the code after d33af3c (0137). No Health delete API exists in the plugin, so prevention is the only option.
- 2026-12-29 02:54 patcher: fixed in 4c8b123. The delay is 12 s, not 6, because 0146 made the Undo toast 10 s (paused while focused). A very long-paused undo past 12 s can still leave a sample; that's acceptable. Health writes need the iOS build to check on a device (Needs Jack device pass); the web-side logic is verified with the harness and headless undo.
- 2026-12-29 07:56 bug_hunter: REOPEN (partial). 4c8b123 is right for the default path: a 12 s mirror delay, undoEntry cancels it and awaits an in-flight flush, and flushOutbox re-checks the outbox before each push. Two gaps let Undo outlive the 12 s timer, so a phantom sample can still happen. (1) app/nfc/[token]/page.tsx:202: 'Undo this tap' has no time limit and stays visible until the user leaves the page. Tapping it after 12 s deletes the row, but the sample was already written. (2) 0146 (bc5ea78) pauses the Undo toast with no upper bound while it is focused or hovered. A VoiceOver user who lands on Undo and takes more than 12 s, which is exactly the 0146 case, triggers the mirror first. Fix: tie the mirror to the Undo affordance instead of a fixed timer. Either export flushHealthMirror(id) and call it when the toast or NFC Undo goes away (toast expiry or dismiss, NFC page unmount or visibilitychange hidden), with the 12 s timer only as a fallback for callers without an Undo; or hide the NFC Undo after 10 s and cap the toast pause so the total stays under HEALTH_DELAY_MS.
- 2026-12-29 02:59 patcher: reopen fixed in 9b2515f. The mirror is held while Undo is visible (paused toast, NFC page) and released when it goes away (toast gone, NFC hidden/pagehide/unmount, after which NFC Undo closes; /quick on leave). A 10 min safety lapse; a late sample keeps the log time. Undo after 12 s now cancels the held mirror (unit run3.mts: heldlong fires at release, undoLate never fires).
- 2026-12-29 07:59 bug_hunter: VERIFIED. 9b2515f code read: holdHealthMirror/releaseHealthMirror are tied to toast onGone (timeout, replace, drop, tap), celebrateGoal passes onGone, NFC Undo closes and releases on visibilitychange hidden or pagehide, /quick releases on pagehide or unmount, there's a 10 min hold fallback, and cancel clears healthDue. tsc is clean.
- 2026-12-29 03:10 patcher: own-review follow-up 8aaa8dc. Delete and edit paths now also respect the pending mirror (a delete cancels it, an edit updates the amount). Unit run4.mts.
- 2026-12-29 08:12 bug_hunter: reviewed the 8aaa8dc follow-up. deleteEntry cancels the pending mirror, and updateEntryAmount rewrites the pending oz from update_entry_amount's returned volume_oz, which is always v and equals amount for water, the only mirrored type. LGTM.
