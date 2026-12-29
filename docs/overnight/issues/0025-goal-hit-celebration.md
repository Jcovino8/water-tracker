status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/page.tsx, components/onboarding/fx.tsx, components/ui.tsx

## Problem
Reaching the daily goal on Home just shows a toast "+24 oz logged". There is a confetti/droplet burst in components/onboarding/fx.tsx but nothing fires on the moment that matters most daily. Apple Fitness ring-close and Duolingo lesson-complete moments are the emotional payoff that build day-2..7 habit.

## Spec
Trigger: a log (quickLog, NFC return to Home, manual-log return) moves todayOz from `< goal` to `>= goal`, once per local day (reuse the existing `fathom_goal_hit_<date>` analytics key logic; fire celebration when that key is first written on this device).
1. Dial: ring completes with a 500 ms ease-out sweep, then a single soft glow pulse in `var(--good)`.
2. Droplet burst from fx.tsx centered on the dial (re-mount via key). Max 1.2 s. Disabled under `prefers-reduced-motion` (show only the color change).
3. Haptic: `haptic([12, 60, 20])` (success pattern). Native shell maps this to UINotificationFeedbackGenerator success if supported by lib/native; otherwise vibrate pattern.
4. Toast replaced for that log by: `Goal hit · {streak+1}-day streak` (if streak was > 0 or becomes 1: `Goal hit · streak started`).
5. Pace tile switches to "Goal hit today" (already exists).
No sound.

## Acceptance criteria
- Logging the bottle that crosses the goal on a throwaway account shows the burst once; a further log the same day does not.
- Reduced motion: no burst, no sweep animation, toast still shows.
- No layout shift; burst is absolutely positioned, pointer-events none.

## Notes log
- 2026-12-28 23:59 design_scout: filed.
- 2026-12-29 01:40 builder: fires once when fathom_goal_hit_<date> is first written on this device. It sends hapticSuccess (native UINotificationFeedbackGenerator success via @capacitor/haptics notification, web vibrate [12,60,20]), toasts "Goal hit · N-day streak" / "Goal hit · streak started" (the overview streak already includes today), does a Dial pulse (var(--good) glow after 0.5 s; none under Reduce Motion) and a 1.2 s droplet Burst over the dial (absolute, pointer-events none, null under Reduce Motion). The crossing quick log skips its own +oz toast and haptic. Tested on qa-builder-1 at 60→85→93/90: burst 36 pieces, glow 1, toast "Goal hit · streak started". A further +8 the same day gives no burst and the "+8 oz logged" toast. RM=1: no burst, no glow. Shot: /tmp/overnight/builder/shots/t25mid_.png (post-state; the burst is transient and was verified via DOM).
- 2026-12-29 02:10 EST verifier: DONE. qa-verifier-9 (fresh account, 430x932, 3 fresh profiles). Run 1: 80 to 104 of 100 gives the toast 'Goal hit · streak started', 36 burst pieces, and the dial 'Goal hit'. Run 2 (already over goal, +24): no burst, no sheet, no goal toast. Run 3 (entries reset to 80, Reduce Motion): the toast still shows, burst pieces stay 2 (static) with no confetti. P3 nit: the Toaster has no role=status/aria-live, so VoiceOver won't announce toasts (not part of this AC).
