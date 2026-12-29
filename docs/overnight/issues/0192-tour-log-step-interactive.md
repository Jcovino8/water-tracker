status: done
type: feature
severity: P2
owner-role: builder
files: components/app-tour.tsx (STEPS ~15-20, blocker ~205, step card ~215-240), lib/celebrate.ts (hold while tour is open), app/(app)/page.tsx (quick log handler dispatches an event)

## Problem
Time from signup to first log is the single strongest day-1 signal (Herald: "find your first win"). The app tour's step 2, "Log in one tap", spotlights the bottle buttons, but a full-screen blocker eats every tap (`<div className="absolute inset-0" onClick={next} />`). Tapping the spotlit +25 oz button just advances the tour. So the user reads "Log in one tap", can't do it, taps Next twice more and then has to find the button again. Duolingo and Apple's own setup flows let you do the thing in place.

## Spec
1. Step 2 ("quick") only, and only when the user has zero entries ever. Taps inside the spotlight hole reach the app:
   - Replace the single blocker with four absolutely positioned blockers around `hole` (top, bottom, left, right), each with `onClick={next}`. Use one full blocker on every other step, and on step 2 for users who already have logs.
   - Body copy on that step when it's interactive: `Tap a bottle button now if you've had water, or tap your Fathom tag with your phone.` The non-interactive copy is unchanged.
2. When a log happens during step 2: Home's quick-log success path dispatches `window.dispatchEvent(new Event("tally:logged"))`, and the tour listens for it.
   - The card swaps to: moji `check`, title `Logged`, body `That's all it takes. Every tap adds to today's ring.` The primary button reads `Next` and moves on to step 3.
   - The dial behind the dim layer updates live (it's outside the hole, but the user sees it when the tour moves to step 3).
   - The 0137 undo toast still appears with its Undo action and must stay tappable. Render the toast layer above the tour (z-index) or delay the toast until the tour closes. Either works, but Undo must never be lost.
3. Celebrations: while the tour is open, `celebrateAchievement` / `celebrateGoal` / `celebrateLevel` queue and play after the tour closes (finish or skip). A First Sip sheet must not appear over the tour.
4. Next still works on step 2 without logging (logging stays optional and real: never auto-log).
5. Reduce Motion: no spring on the card swap.

States:
- Offline log (queued in the outbox): it still counts, and the "Logged" card shows.
- Log failure: the card stays on step 2 and the existing error toast shows above the tour.

## Acceptance criteria
1. On a fresh qa account, on the tour's step 2, tapping +25 oz inside the spotlight logs 25 oz (entry row exists), and the card changes to "Logged".
2. Tapping outside the hole on step 2 advances the tour as before.
3. The First Sip achievement sheet appears only after the tour is finished or skipped.
4. The undo toast is visible and Undo works while the tour is open.
5. For an account with existing logs (Profile › replay tour), step 2 isn't interactive and the copy is unchanged.
6. VoiceOver: the spotlit buttons are reachable on step 2. Set `aria-modal` to false on that step, or move focus into the hole.
7. No emojis and no exclamation points.
claimed: builder
note: builder - step 2 interactive for zero-log accounts (blockers around hole, aria-modal=false, no focus trap/inert there); tally:logged swaps to check moji "Logged"; toasts raised to z-[110] so Undo stays tappable; achievement sheet + level toast queue until tour closes (goal celebration not held since it carries Undo, 0137); log failure toasts error and stays on step 2. Also fixed: a manual tour start now clears a pending automatic tour so Skip no longer reopens it at step 1. Shots /tmp/overnight/builder/shots/t192f_profile.png (before), t192a_profile.png (logged), t192d_profile.png (account with logs, unchanged).
note: builder - nit: tour card bg-white/95 (was translucent bg-surface) in 505fe7d; shot t192g_crop.png
- 2026-12-29 05:20 verifier: DONE (0c8e4c5). qa-builder-5 with 0 logs, Profile > Take the app tour > Next: step 2 "Log in one tap" has aria-modal=false and the copy "Tap a bottle button now if you've had water...". Tapping +25 oz inside the hole turns the card into "Logged · That's all it takes. Every tap adds to today's ring." The DB has a 25.0 manual row (AC1). The toast "+25 oz · My bottle logged · Undo" shows above the tour. Undo shows "Removed" and the DB count is 0 (AC4). On skip the First Sip unlock sheet appears only afterward, with no other dialogs while the tour is open (AC3). A tap outside the hole (215,80) advances to "A goal that adapts" (AC2). qa1 (has logs): step 2 is aria-modal=true with the unchanged copy "Tap a bottle button, or tap your Fathom tag with your phone.", and an outside tap advances (AC5). AC6: on the interactive step there's no focus trap or inert, and a real click reached the spotlit button. No emojis, no ! (AC7). Cleanup: qa-builder-5's water_entries deleted.
