status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/page.tsx (Streak StatTile ~437), new components/streak-sheet.tsx, lib/tally.ts (overview fields already present: current_streak, best_streak or equivalent, daily, frozen_days, freezes_banked)

## Problem
Streak freezes (0031) are a strong retention mechanic, but users only find out they exist the morning after they miss a day ("A freeze saved your 8-day streak"). Before that there's no way to see how many are saved, how to earn one, or what the streak looks like. The Streak tile on Home isn't tappable, and the only other mention is the small "2 freezes saved" line on Trends. Duolingo's streak screen (calendar, freeze count, how to earn) is the reference. Knowing a safety net exists reduces streak anxiety and lapses after a miss.

## Spec
1. Make the Home Streak tile a button (aria-label "Streak, {n} days. Open streak details") that opens a Sheet titled `Streak`.
2. Sheet content, top to bottom:
   - Header: Moji `flame` at 56px, then `{n}` in num 56px with `days` small beside it, then the sub `Goal hit in a row`. When n = 0: `0` and the sub `Hit today's goal to start one`.
   - A row of two stats (glass mini cards): `Best · {best} days` and `Goal days · {total goal days since first_day}` (use what overview has. If best isn't available, show only goal days).
   - **Last 14 days:** a 7×2 grid of 28px dots with weekday initials above the first row. Goal hit is a filled hydro dot with a check, frozen is a shield Moji at 20px, missed is an outlined ink/20 ring, today is a dashed ring (in progress), and before first_day shows nothing. Legend under it in text-[0.75rem] text-ink-3: `Goal hit · Freeze · Missed`.
   - **Freezes card:** two slots (shield Moji at 32px, full opacity when banked, 25% opacity outline when empty), title `{banked} of 2 freezes saved`, and body:
     - banked < 2: `Every 7 goal days earns one. {7 - (n % 7)} more to your next.`
     - banked = 2: `You're fully stocked. A freeze covers one missed day automatically.`
     - Always add the line: `A freeze keeps your streak going but doesn't count as a goal day.`
3. Earned moment: when `freezes_banked` rises compared with `localStorage fathom:freezes:seen` (and isn't the first load ever), show toast `You earned a streak freeze. It covers a missed day for you.` with a light haptic. Then update the seen value. Queue it after any goal celebration (0111 queue).
4. No exclamation points. Don't mention oz amounts.

## States
- Loading: the tile stays non-interactive until overview loads.
- New user (no first_day): the sheet shows 0, an empty grid with today dashed, and the freezes card with 0 of 2 and "Every 7 goal days earns one. 7 more to your next."
- Error: not reachable, since it uses data that's already loaded.

## Acceptance criteria
- Demo: tapping Streak opens the sheet with 22 days, 14 dots matching Trends, and the freezes card matching freezes_banked. Shot at 430x932.
- A fresh qa account shows the new-user state. Shot.
- Seed a qa account with 6 goal days, then log to goal on day 7: the earned toast shows once and not again on reload.
- VoiceOver reads each dot as "Mon Dec 21, goal hit" / "streak freeze" / "missed".
- Dynamic Type 130%: the dot grid doesn't clip (dots can shrink to 24px).

## Notes log
- 2026-12-29 03:36 design_scout: filed (streak protection visibility; Duolingo-style).
- 2026-12-29 03:48 design_scout: review shots pass, design accepts.
- 2026-12-29 03:45 EST verifier: DONE (v0157.mjs and v0157t.mjs, fresh profiles). Demo: the tile reads 'Streak, 22 days. Open streak details'. The sheet shows 22 days, Best 22, Goal days 22, 14 dots ('Wed, Dec 16, goal hit' ... 'Tue, Dec 29, today, in progress'), and '2 of 2 freezes saved · You're fully stocked', which matches the server overview (freezes_banked 2, streak 22). At a 20.8px root (130%), the dots stay 28px and nothing is clipped or overflowing (shot v0157xl.png). qa6 with no logs: '0 days · Hit today's goal to start one', every dot 'before you started', '0 of 2 · 7 more to your next'. Toast: I seeded 6 goal days plus 76 oz today, so streak 6 and banked 0, then tapped +24 to reach goal. 'You earned a streak freeze. It covers a missed day for you.' showed once and seen went 0 to 1. Two reloads showed no freeze toast. P3 nit: the freeze toast is queued behind the 10 s Undo toast and the goal toast, so it appears about 12-13 s after the tap, by which point a user may have left Today. Consider merging it into the goal toast, as celebrateLevel does. Seed rows deleted.
