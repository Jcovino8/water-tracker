status: open
type: design
severity: P3
owner-role: builder
files: app/(app)/social/page.tsx (friend sheet), get_crew (additive field) or a small new RPC, the friend_cheers migration (nudge returns the "They're in quiet hours" error)

## Problem
At 3 AM, the friend sheet (s149b_social.png) offers a big primary "Nudge to drink" for Sam at "0% of goal · 0 oz today". Tapping it fails server-side with "They're in quiet hours. Try again later." (nudge RPC, friend_cheers migration line ~181). So the primary action on the sheet is one that will fail, and "0%" at 3 AM frames a sleeping friend as behind. Strava and Apple Fitness never prompt you to poke a friend who is asleep.

## Spec
1. Add `quiet boolean` per friend to the get_crew result: true when the friend's local time is inside their quiet hours, or before their wake time. Use the same coach_in_window check the nudge RPC uses. It's additive, and the field is null for blocked or hidden users. Don't expose their actual times.
2. Sheet when `quiet`:
   - Stat line: `Their day hasn't started yet` instead of `0% of goal · 0 oz today` (only when oz = 0; if they logged, show the normal line).
   - Primary button disabled and secondary-styled: `Nudge later`, with helper text under it (text-[0.8125rem] text-ink-3): `They're in quiet hours. Nudges open when their day starts.`
   - A cheer (if the sheet offers one) stays enabled. Cheers are passive and don't push at night. Confirm against friend_cheers. If cheers push, apply the same disable.
3. Board row: no change (keep it calm, with no "sleeping" badge).
4. Keep the server check as the source of truth. If the RPC still returns the quiet error (a race at the boundary), show it as the same helper text, not a toast error.

## Acceptance criteria
- With a qa friend whose quiet hours cover now, the sheet shows "Their day hasn't started yet" and a disabled "Nudge later". Shot.
- Outside quiet hours: unchanged, nudge works. Shot.
- get_crew never returns quiet_start/quiet_end values, only the boolean.

## Notes log
- 2026-12-29 03:25 design_scout: filed from the 0149 review shot (social motivation without spam).
