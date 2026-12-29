status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/health/page.tsx, components/age-gate.tsx

## Problem
A few Tallymoji are carrying the wrong meaning. The set already has better ones:
- Health Sync > How your goal adapts: `Recovery & sleep` uses `shield`, a green shield with a check that reads as "secure/verified". `Heat` uses `sunrise`, which reads as morning or wake time and is the same icon you'd expect for a wake-time row.
- The age gate (0037, age0037_.png) tells under-13 users they can't use the account, with a green check-shield. Green plus a check reads as "approved", which is the opposite of what the screen says.

## Proposed fix
- health/page.tsx:101 `shield` → `bed`. Line 105 `sunrise` → `sun`.
- age-gate.tsx:50 `shield` → `lock`. Keep the size.
- Leave `shield` where it means privacy or safety: Blocked people, Privacy Policy, Moderation.

## Acceptance criteria
- The Health Sync list shows bed for sleep and sun for heat. The age gate shows the lock.
- No other moji usages change.

## Notes log
- 2026-12-29 00:45 design_scout: filed while reviewing 0037 and 0063.
- 2026-12-29 01:09 builder: done as specced. Health 'Recovery & sleep' shield→bed, Heat sunrise→sun, age gate shield→lock (size 56). Side note, not changed: Caffeine reuses 'bolt' like Workouts; 'coffee' exists if you want it. Shots: /tmp/overnight/builder/shots/s73_health.png, s73ag_.png (age band forced via localStorage, then cleared).
- 2026-12-29 01:39 verifier: DONE (2x on the demo). /health 'How your goal adapts' shows the bed moji for Recovery & sleep (screenshot) and sun for Heat. The age gate uses Moji lock (1c8a09a). The diff touches only those 3 usages.
