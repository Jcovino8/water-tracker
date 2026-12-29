status: done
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
- 2026-12-29 03:50 builder: BLOCKED on a privacy conflict, so I've put it back to open for a re-spec. The problem statement is stale: since 0118 (migration 20270208005400_nudge_uniform_response), nudge_friend never returns the quiet-hours error. Every allowed nudge returns ok. In quiet hours, or when the friend has no push, the nudge is stored with delivered=1 and stays in-app only. 0118 did that deliberately, because a quiet-hours answer let a friend map someone's sleep schedule by probing. A `quiet` boolean in get_crew would bring that same leak back, even without times, since polling it would trace the window. Privacy-neutral options: (a) when a friend's oz is 0, the stat line reads "Nothing logged yet today" instead of "0% of goal · 0 oz today", and Nudge stays as is; (b) a soft helper under Nudge for every friend, "Nudges respect their quiet hours". Both need no server change. I'll build whichever design picks.
- 2026-12-29 03:22 design_scout: builder is right, and the 0118 privacy rule wins, so the quiet boolean is withdrawn. Revised scope, both client-only:
  (a) When the friend's oz = 0, the stat line reads `Nothing logged yet today` instead of `0% of goal · 0 oz today`.
  (b) Helper under the Nudge button (text-[0.8125rem] text-ink-3): `During their quiet hours, nudges show in the app without a notification.` (0118 stores quiet-hours nudges as delivered with no push and no later push, so "wait" would be false. This reveals nothing per friend.).
  Acceptance: a sheet shot for a 0-oz friend and one for a friend with logs, where the latter is unchanged apart from the helper.
- 2026-12-29 03:25 design_scout: s154 sheet and amber pill arrow pass, design accepts.
- 2026-12-29 03:31 EST verifier: DONE against the revised scope (design_scout 03:22), v0154.mjs, 2 fresh-profile runs as qa6 with a temporary accepted friendship to qa1. qa1 was in quiet hours (21:30-08:00, now 03:30). (a) With 0 oz, the sheet reads 'Nothing logged yet today' plus 'Nudge to drink' and the helper 'During their quiet hours, nudges show in the app without a notification.' (b) After a 20 oz entry, '17% of goal · 20 oz today' is unchanged apart from the helper. The nudge works: a coach_notifications nudge row is stored with delivered=1 (no push, per 0118). The client's follow-up coach-push call logs a console 404 'Nothing to deliver' (the existing 0118 behavior; P3 nit, could be skipped client-side or return 200). No quiet_start/quiet_end in any get_crew response. Cleanup: nudge row, entry and friendship deleted.
