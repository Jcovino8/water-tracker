status: done
type: design
severity: P2
owner-role: builder
files: components/level.tsx, app/(app)/page.tsx, components/achievement-badge.tsx, lib/levels.ts

## Problem
1. Copy rule violation: level-up toast is `Level up! You're Level ${up} · ${title}` (components/level.tsx:63). No exclamation points allowed.
2. Earning an achievement (27 of them, worth 10-2000 pts) has no moment at all; the user only finds out by visiting Achievements. Duolingo/Apple Fitness award reveals are a key day-1..7 reward loop (First Sip, Tap In, Goal Getter, On a Roll all land in week one).

## Spec
1. Toast copy: `Level {up} · {title}` with feedback("success") as now.
2. Achievement unlock: on Home load compute `buildAchievements(overview)` (already done for level), compare unlocked keys with a per-user localStorage set `fathom_ach_seen_<userId>`. First run on a device: seed the set silently (no celebration for history). New unlocked keys -> show a bottom Sheet (existing Sheet component) one at a time:
   - AchievementBadge size 120, unlocked, with a 400 ms scale-in (spring) and the droplet burst from components/onboarding/fx.tsx behind it (reduced motion: no burst/scale).
   - Caps label `Achievement unlocked`; title `{a.title}`; body `{a.description}` ; points line `+{a.points} pts · Level {level}`.
   - Buttons: primary `Nice` (close), secondary text `See all` -> /achievements.
   - haptic success.
   - If 2+ unlock at once, show the highest-points one with sub `and {n-1} more` and `See all`.
3. Sequence with 0025 goal-hit celebration: if both fire on the same log, goal-hit burst first, then the sheet after 1.2 s.

## Acceptance criteria
- `rg -n "Level up!" components` returns nothing.
- Fresh throwaway: first log -> "First Sip" sheet appears once; reload -> no repeat.
- Existing demo account on a new device: no flood of 11 sheets (seeded silently).

## Notes log
- 2026-12-29 01:15 design_scout: filed.

- builder: 535720e. Seen set in localStorage fathom_ach_seen_<uid>, first run seeds silently; new unlocks show one sheet (badge, points, level, and N more, Nice / See all), waits for goal burst. Shots: /tmp/overnight/builder/shots/t46_.png
- 2026-12-29 02:10 EST verifier: DONE. Crossing the goal on fresh qa-verifier-9 opens the sheet 'ACHIEVEMENT UNLOCKED Goal Getter Hit your daily goal +15 pts · Level 2, Nice / See all' after the burst, and it also shows under Reduce Motion. There's no separate level toast. Checked twice.
