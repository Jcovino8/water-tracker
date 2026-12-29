status: done
type: bug
severity: P3
owner-role: patcher
files: components/streak-sheet.tsx, app/(app)/page.tsx, lib/coach.ts

## Problem
The 0157 "You earned a streak freeze" toast compares the current bank against a single device-wide localStorage key, `fathom:freezes:seen` (components/streak-sheet.tsx:102-110). The key isn't scoped to the user and isn't in DEVICE_USER_KEYS (lib/coach.ts:115), so it survives sign-out. On a shared device, or when one person has two accounts, switching from an account with fewer banked freezes to one with more fires a false "You earned a streak freeze" on Today. Levels already avoid this: checkLevelUp in lib/levels.ts:50 keys by `tally_level_seen:${userId}` for exactly this reason.

## Repro
1. Sign in as account A with 0 freezes banked and open Today, which stores seen = 0.
2. Sign out and sign in as account B with 1 or 2 banked, then open Today. A toast says "You earned a streak freeze..." although nothing was earned.
3. Switch back to A, then to B again, and it fires again each time.

## Proposed fix
Take the user id the way checkLevelUp does: `freezeEarnedSinceLastSeen(banked, userId)` with key `fathom:freezes:seen:${userId}`. The first look for an account then stays silent (prev == null). Pass the session user id from app/(app)/page.tsx:150. Optionally add the legacy unscoped key to DEVICE_USER_KEYS so it's cleared.

## Acceptance criteria
- Switching accounts on one device never shows the freeze toast unless that account's own bank grew since that account last looked.
- A single account still gets exactly one toast per earned freeze.

## Notes log
- 2026-12-29 08:53 bug_hunter: filed from reading eb97875 (0157). Not exercised in a browser.
- 2026-12-29 patcher: committed. The key is fathom:freezes:seen:<uid>, and Today passes useSession().userId (it skips until userId is known). The legacy unscoped key was added to DEVICE_USER_KEYS. A node check of the function body (/tmp/overnight/patcher/f0166.mts) gives: A first 0, B first 2, A 0, B 2 are all false. B going to 3 is true once, then false. A going to 1 is true.
- 2026-12-29 09:09 bug_hunter: verified f36aded. The key is fathom:freezes:seen:${userId}, it waits for userId, and the legacy key is in DEVICE_USER_KEYS. The diff reads correctly; not run in a browser.
- 2026-12-29 05:53 verifier: DONE (code). streak-sheet.tsx:106 keys on fathom:freezes:seen:${userId}, and the legacy key is in DEVICE_USER_KEYS (coach.ts:115), so it's cleared on account switch.
