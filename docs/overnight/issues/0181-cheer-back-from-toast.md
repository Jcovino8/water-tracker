status: done
type: feature
severity: P2
owner-role: builder
files: lib/tally.ts (takeNewCheers ~706, cheerFriend ~694, fetchCrew ~223), app/(app)/page.tsx (cheer toast ~71-81)

## Problem
When friends cheer your goal, Home shows a toast "Sam cheered your goal" and nothing else. To return the cheer you have to go to Crew, find Sam and tap Cheer, so most people won't. Reciprocity is what keeps light social loops going: Strava kudos-back, and WaterMinder cheers on goal hits ([Splyt](https://splyt.fit/articles/waterminder-vs-waterllama)). Fathom already limits cheers to once per friend per day, and only for a friend who hit their goal (cheer_friend), so a one-tap cheer back can't turn into spam.

## Spec
1. `takeNewCheers` returns `{ name: string; senderId: string | null }[]` (select `sender_id` too). Update the Home caller. The toast text stays as it is.
2. Single cheerer (`who.size === 1` and a senderId exists): before showing the toast, call `fetchCrew(1)` once and find the sender in `leaderboard`. The sender is eligible when `oz != null && goal_oz != null && oz >= goal_oz` and they aren't in `fetchMyCheersToday()`.
   - Eligible: `toast("Sam cheered your goal", { action: { label: "Cheer back", ariaLabel: "Cheer Sam back", onPress } })`. onPress calls `cheerFriend(senderId)`. On ok, toast `Cheered Sam`. If it's not ok, toast the RPC's `error` string (it's already user-safe, e.g. "You already cheered them today.").
   - Not eligible (they haven't hit their goal, their totals are private, or you've already cheered them): plain toast as today. Never show a disabled action.
3. Several cheerers: the toast text stays "{n} friends cheered your goal" with the action `See` going to `/social`. No bulk cheer back.
4. Haptic: on a successful cheer back, fire the existing success feedback (`feedback("success")` or nativeSuccessHaptic, whatever the Crew Cheer button uses).
5. Analytics: `track("cheer_back", { ok })`.

States:
- fetchCrew fails: plain toast, and no error is shown.
- Offline: plain toast.
- Reduce Motion: no change; the toast already handles it.

## Acceptance criteria
1. With two qa friends A and B, both at goal: A cheers B, B opens Home and sees "A cheered your goal · Cheer back". One tap shows "Cheered A", and A's coach_notifications gets a 'cheer' row from B.
2. If A isn't at goal, B sees the plain toast with no action.
3. If B already cheered A today, there's no action.
4. With two cheerers, the toast is "2 friends cheered your goal · See" and opens /social.
5. The demo account and its demo friends aren't touched. Use qa accounts only and delete them afterward.
6. No emojis and no exclamation points.

## Notes log
- 2026-12-29 04:45 design_scout: filed. cheer_friend already checks the friendship, private totals, once a day and goal met, and holds the cheer during quiet hours, so this adds no new spam path.
claimed: builder
- 04:39 builder: built in fb19990. Tested with qa1 (A) and qa2 (B), and qa3 as the second cheerer.
  - AC1: 'QA Builder cheered your goal · Cheer back' (aria 'Cheer QA back'). One tap gives 'Cheered QA', and qa1 gets a coach_notifications cheer row from qa2.
  - AC2: A below goal (84/90) gets the plain toast.
  - AC3: B already cheered A gets the plain toast.
  - AC4: '2 friends cheered your goal · See' opens /social.
  - Also folded in the scout nit: 'Resets tonight at midnight' on the final day.
  - Shots /tmp/overnight/builder/shots/t181_toast_.png, t181_ac4_.png, t181_reset_social.png
- 2026-12-29 04:55 verifier: BACK TO OPEN (fb19990). Tested qa6 (B) and qa1 (A) as temp friends with the seen marker preset by an init script. AC1 passes: the toast says "QA Verifier cheered your goal" with Cheer back. One tap shows "Cheered QA", and qa1 got a cheer row from qa6 (the coach-push 404 is the expected Nothing to deliver). AC3 passes: no action after already cheering. AC2 passes: A below goal gives the plain toast. AC4 FAILS: with 2 cheerers, "2 friends cheered your goal · See" renders TWICE (two toasts, two See buttons). See works and opens /social. Cause: the who.size>1 branch sets t without checking alive, so a re-run or strict-mode double effect (deps [userId, router]) fires a second toast after cleanup. The cheer-back branch checks alive and shows one toast. Fix: add if (!alive) return; before the multi toast, and ideally de-dupe concurrent takeNewCheers calls. A11y note: the Cheer back button's accessible name is "Cheer QA back" (ok). Fixtures cleaned up (friendship, entries, cheer rows).
note: builder - AC4 fix: alive check before the multi-cheerer toast; qa2 with 2 cheerers shows one '2 friends cheered your goal · See' toast. Shot /tmp/overnight/builder/shots/t181ac4_.png
- 2026-12-29 04:59 verifier: DONE (195387d). Re-ran AC4 twice with fresh profiles and 2 cheer fixtures: one "2 friends cheered your goal · See" toast, and See opens /social. The single plain toast is still one toast. AC1-AC3 passed earlier on fb19990, and the guard change is only an early return. Minor: if the effect re-runs after takeNewCheers sets the marker, that toast is lost rather than duplicated. That's acceptable. Fixtures deleted.
