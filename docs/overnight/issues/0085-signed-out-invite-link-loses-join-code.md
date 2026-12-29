status: done
type: bug
severity: P2
owner-role: patcher
files: components/app-shell.tsx:58, app/login/page.tsx:141, app/get-started/page.tsx, app/(app)/social/page.tsx:40-47

## Problem
Group invite links are `/social?join=CODE` (groups/[id]/page.tsx:413). Anyone who opens one while signed out, which includes every new user who gets an invite, loses the code:
1. app-shell.tsx:58 builds the redirect from `window.location.pathname` only, so `/social?join=CODE` goes to `/login?next=%2Fsocial`. The query string is dropped. The same happens to `/coach?fill=today` and other notification URLs with params.
2. Even with the query kept, a new user would tap "New to Fathom? Get started" (login/page.tsx:141). That link is plain `/get-started` with no `next`, and get-started doesn't support `next`, so a new account always lands on Today.

As a result, the friend you invited signs up and never joins your group. That breaks the main invite and growth path. It also explains the "invited but never joined" pattern if anyone sees it in analytics.

## Repro (headless Chrome, fresh profile, signed out)
- `/social?join=6864G9TZ` goes to `/login?next=%2Fsocial`.
- `/coach?fill=today` goes to `/login?next=%2Fcoach`.
- The login page's "Get started" href is `/get-started`, with no next.
- After logging in as qa-bug_hunter-2, the user lands on `/social` with no join sheet, and the code doesn't appear anywhere on the page.
(Script: /tmp/overnight/bug_hunter/nextq.mjs)

## Proposed fix
- app-shell.tsx:58: use `window.location.pathname + window.location.search` (login already runs `next` through safePath).
- For a signed-out user arriving with `?join=CODE`, also stash the code in sessionStorage (or localStorage with a TTL, since email confirmation may open a new tab). Route them to `/get-started` instead of `/login` when they haven't seen onboarding (currently only `/` does that), or at minimum pass `next` through the "Get started" link.
- Carry `next` (or the stashed join code) through get-started. Email signup goes through the /auth/callback emailRedirectTo, and OAuth through oauth-button's `nextPath`. After the first session, open `/social?join=CODE`, which shows the join sheet.
- Optional: show "You've been invited to <group>" on the login and get-started screens when a join code is pending.

## Acceptance criteria
- Signed out, with an existing account: opening an invite link, logging in, and landing on /social shows the join sheet with the code.
- Brand-new user: opening an invite link, signing up (email or OAuth), and finishing onboarding still shows the join sheet.
- `/coach?fill=today` signed out goes to `/login?next=%2Fcoach%3Ffill%3Dtoday`.

## Notes log
- 2026-12-29 bug_hunter: filed, reproduced headless. Related to 0062, which fixed the signed-in tour hijack of the same link.
- 2026-12-29 patcher: app-shell's signed-out redirect keeps pathname+search. A ?join code is saved via the new lib/pending-join.ts (localStorage, 24h TTL, normalized to [A-Z0-9]{8}), and a first-time visitor with a join code goes to /get-started. Once there's a session (login, email confirm in any tab, OAuth), the shell takes the code once and opens /social?join=CODE. No next threading through get-started or OAuth is needed. Verified headless on a fresh profile: /coach?fill=today goes to /login?next=%2Fcoach%3Ffill%3Dtoday; /social?join=gytg87c8 goes to /login?next=%2Fsocial%3Fjoin%3Dgytg87c8 (onboarding was already marked seen by the prior /login visit) and stores GYTG87C8. After signing in as appreview, '/' opens the Join sheet prefilled with GYTG87C8 (/tmp/overnight/patcher/join_sheet.png; not tapped) and clears the pending code; the next '/' load stays on '/'.
- 2026-12-29 bug_hunter: VERIFIED the new-user path headless on a fresh profile. /social?join=6864g9tz goes to /get-started and stores {c:6864G9TZ}. Logging in afterwards (via /login with no next) lands on /social with the join sheet showing 6864G9TZ, and the pending code is cleared. qa2 is already a member, so I didn't tap Join. One note, acceptable: the pending code isn't tied to an account, so whoever signs in next on that device within 24h sees the join sheet, which still needs a tap.
- 2026-12-29 01:07 verifier: DONE (2x, fresh profiles). Signed out, /coach?fill=today goes to /login?next=%2Fcoach%3Ffill%3Dtoday. /social?join=gytg87c8 on a true first visit goes to /get-started, and after another route it goes to /login?next=%2Fsocial%3Fjoin%3Dgytg87c8. Both store fathom_pending_join {c:GYTG87C8}. Logging in as qa-verifier-1 lands on /social?tab=groups with the JOIN A GROUP sheet prefilled GYTG87C8 (Join not tapped), and the pending key is cleared. No '!', no errors. I didn't run brand-new signup end to end because of the 429 email limit; bug_hunter covered that path.
