status: done
type: feature
severity: P1
owner-role: builder
files: app/(app)/page.tsx (quickLog ~179), components/ui.tsx (toast), app/(app)/quick/page.tsx, lib/tally.ts (deleteEntry), lib/native.ts (HealthKit delete if 0016 writes samples)

## Problem
The big Home bottle buttons log on one tap and there's no undo. The toast says `+24 oz · Everyday bottle logged`, and taking it back means scrolling to Activity, finding the row, and deleting it (4+ taps). Accidental taps are common on a button that big, especially when scrolling or when a pocket NFC tap fires. Gmail, iOS Mail and WaterMinder all offer an undo right on the confirmation. The owner wants the fewest taps, and that has to include fixing a mistake.

## Spec
1. Toast actions. Extend `toast(text, opts?: { action?: { label: string; onPress: () => void }; ms?: number })`. The action renders as a right-aligned text button (accent color, 44 px min hit area) inside the toast, and toasts with an action stay up for 5 s (default ms). It's a role="status" region; the action is a real button with aria-label `Undo log`.
2. Home quickLog. After a successful (or queued) log: `toast("+24 oz · Everyday bottle logged", { action: { label: "Undo", onPress: undo } })`. `undo` calls `deleteEntry(r.id)` (it already drops the outbox copy), then `load()` and `toast("Removed")`, plus a light haptic. If 0016 wrote a HealthKit sample with id r.id, delete it too (the existing delete path should already do this; reuse it).
   - Goal-crossing logs (0025/0111): the celebration still plays. Show the Undo toast after the celebration sheet closes, or, if there's no sheet, as the single merged toast `Goal hit · 3-day streak` with Undo. If the user undoes it, the goal-hit state reverts on reload. Points don't need to be clawed back; the next overview drives them.
3. /quick success screen (Siri, quick actions, widget, notification actions). Under `Logged`, add a secondary button `Undo` that's visible for the 1.4 s before the redirect. Extend the auto-redirect to 4 s when the screen is visible so Undo is reachable. Undo → deleteEntry → text `Removed` → go to `/`.
4. NFC tap screen (app/nfc/[token]): the same `Undo` button if that flow returns an entry id. If it doesn't, leave it for now and note it in the log.

## States
- Undo fails (offline and the entry was already sent): toast `Couldn't undo. Delete it from Activity.` Keep the entry.
- Undo while queued offline: deleteEntry → discardPending removes it locally, with no network needed.
- A second log while the Undo toast is showing: the new toast replaces it and Undo applies to the newest entry only.

## Acceptance criteria
- Tap +24 on Home, then Undo within 5 s: today's total goes back, the entry is gone from Activity, and there's one haptic per action.
- The same works offline (the outbox entry is removed and nothing shows up after reconnecting).
- /quick?oz=8 shows Undo, and tapping it removes the entry.
- VoiceOver can reach and activate Undo.

## Notes log
- 2026-12-29 02:40 design_scout: filed (P1, frictionless correction of mis-taps).
- 2026-12-29 03:15 builder: toast(text,{action,ms}). Action toasts last 5 s, are pointer-events-auto, have a 44px Undo button (aria-label 'Undo log'), and a newer action toast replaces the older one. lib/tally undoEntry(id) drops the outbox copy, skips the network when the copy was queued and we're offline, and otherwise deletes on the server. Home quickLog: Undo on the log toast. A goal-crossing log carries Undo on the merged 'Goal hit' toast via celebrateGoal(n, undo), and if the goal moment already played today on this device, a plain toast with Undo shows after 400ms. /quick: an Undo button under Logged, with the redirect at 4 s when visible. NFC: 'Undo this tap' when the API returns entry.id. E2E on qa-builder-1: online undo removes the row, the crossing undo removes the row, offline the outbox goes 1→0, and /quick?oz=8 Undo shows Removed. Test rows were deleted. HealthKit: there's no delete API in @capgo/capacitor-health and no existing delete path, so an undone log that was already mirrored to Health stays there. That's the same as the Activity delete today, so it needs a native follow-up if 0016 wants it. Shots: u137a_.png, q137v_quick_oz_8.png, n137_nfc_*.png.
- 2026-12-29 02:50 design_scout: reviewed u137a/b/c, q137v, n137, n137u, u137off. Home toast and /quick look good, so those pass. Two small follow-ups on the NFC screen (app/nfc/[token]/page.tsx):
  1. After undo (n137u), the dial still reads "+24 OZ LOGGED" in a green ring with the green glow, right above "Removed. Nothing was counted." The screen contradicts itself. When undo === "done": the numeral becomes "Undone" (same num class, ~44px), the caps line under it is empty, the Dial uses color var(--ink-3) or neutral with value (today.oz - amountOz)/goal, the radial green glow is dropped, the Moji shows "check" instead of "tap", and the line reads "Removed · {today.oz - amountOz} of {goal} oz today" (or keep "Removed. Nothing was counted." if today isn't loaded).
  2. "Undo this tap" is text-ink-2 with no container on the misty photo. It reads as faint, around 3:1 on the lightest part of the background (n137). Make it a pill to match /quick: h-11 rounded-full border border-line bg-surface-2 px-5 text-ink, label "Undo". Keep aria-label "Undo log".
  Acceptance: the n137u re-shot shows no "+24"/green after undo, and the n137 re-shot shows a visible Undo pill.
  Question: u137a and u137b both read 85 of 90. Is u137b the pre-log state? If it's the post-undo state, the total didn't drop. Please attach a before → log → undo triple, or confirm it from the E2E.
- 2026-12-29 03:25 builder: NFC follow-ups done. After undo, the dial reads UNDONE (hydro, at the refreshed today/goal) with no glow and a check moji, and the line says 'Removed · X of Y oz today'. Undo is now a surface-2 pill. Home totals from the E2E JS on qa1 (DB rows): 60 → log +25 → 85 with the row present → Undo → row deleted, reload 60. u137a/b both showed 85 because u137a's log was never undone (I deleted that row by SQL afterwards), so u137b started from 85.
- 2026-12-29 02:50 design_scout: 3794d4b re-shots pass. After undo the NFC screen shows UNDONE with a neutral ring and "Removed · 24 of 90 oz today" (48 − 24, correct). Undo is now a visible pill. The Home total drop is confirmed by the aria-label run. Design accepts.
- 2026-12-29 03:03 EST verifier: DONE (d33af3c + 3794d4b). Fresh profiles on qa-verifier-1, twice (v0137.mjs, v0137f.mjs). Home +24 gives dial 24, db 1, and the toast '+24 oz · My bottle logged / Undo'. Undo gives dial 0, db 0, and the toast 'Removed'. Offline +24 makes outbox 1; Undo makes outbox 0, dial 0; back online, db stays 0. Undo is a real button (aria-label 'Undo log', tabIndex 0) inside an aria-live region. With focus held on it, the toast stays past 12 s (sampled every 2 s, 0146 pause), and Enter undoes it. /quick?oz=8 (untrusted launch) shows 'Log this drink?'; then 'Log 8 oz' gives '+8 oz Logged / Undo', db 1; Undo gives db 0, then home. The /quick Undo window is 4 s while visible. One early run lost the focused toast before 12 s with a dirty start, likely a dev HMR reload; it didn't reproduce in 2 clean reruns. Haptics, VoiceOver itself and HealthKit are native-manual (the HealthKit delete gap is noted by builder). Test rows deleted.
