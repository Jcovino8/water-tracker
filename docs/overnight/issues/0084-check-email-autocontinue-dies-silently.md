status: done
type: bug
severity: P3
owner-role: patcher
files: app/get-started/page.tsx

## Problem
The check-your-email wait screen added in 0038 polls `signInWithPassword` every 4 seconds (get-started/page.tsx:238 and 266-281). Any error other than "Email not confirmed" sets `stopped = true` for good (line 279). But the screen keeps showing "Waiting for confirmation…" with the pulsing dot (line 309), so nothing tells the user that auto-continue has stopped.

Errors that end polling in normal use:
- Transient network failures. The usual flow is to tap Open Mail, which backgrounds the page, then return. iOS often fails the first fetch after resume, or after switching between Wi-Fi and cellular. supabase-js returns this as an AuthRetryableFetchError ("Failed to fetch" or "Load failed"), not as "not confirmed". The `!navigator.onLine` guard doesn't catch it, because the device reports online.
- 429s. Password sign-ins share the per-IP `/auth/v1/token` bucket with token refreshes: 150 per 5 minutes, burst 30, and failed sign-ins count ([Supabase auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)). At 4 seconds, one waiting tab spends 75 per 5 minutes, half the IP's budget. On shared or carrier-NAT IPs, or with a second tab, it hits 429 and stops.

After it stops, the user taps the link in Mail and comes back to a screen that never moves.

## Repro
1. Sign up by email on /get-started. The wait screen appears.
2. In DevTools, set the network to Offline for about 5 seconds while leaving navigator.onLine true. Or block `*/auth/v1/token*` for one request.
3. Restore the network and confirm the email from another device. The screen stays on "Waiting for confirmation…" indefinitely.

## Proposed fix
- Stop only on `error.code === "invalid_credentials"`. For any other error (no code, a status of 0 or 5xx, or 429), keep polling with exponential backoff (4s, 8s, 16s, capped at 30s). Use `error.code === "email_not_confirmed"` rather than matching on the message.
- Slow down after the first 2 minutes, to every 15 seconds.
- Run one tick right away on `visibilitychange` to visible and on `online`, so returning from Mail continues quickly without fast polling.
- When polling ends (the 15-minute cap or a credentials error), replace "Waiting for confirmation…" with "Confirmed? Log in" and a button linking to /login, prefilled with the email.

## Acceptance criteria
- A single failed request in the middle of waiting doesn't end auto-continue. The screen continues within about 5 seconds of confirmation once the network is back.
- One waiting tab makes fewer than 40 token requests in 5 minutes after the first 2 minutes.
- When auto-continue gives up, the copy says so and offers a way forward.

## Notes log
- 2026-12-29 bug_hunter: found reviewing commit 538fece (0038).
- 2026-12-29 patcher: get-started CheckEmail polling now uses setTimeout. It stops only on invalid credentials (code or message) or the 15 min cap. 'Not confirmed' resets the backoff; any other error, including network failures and 429s, backs off 8s, 16s, then 30s and keeps going. It slows to every 15s after 2 min (about 20 requests per 5 min). It ticks right away on visibilitychange to visible and on online. When it gives up, the waiting line is replaced by 'Already confirmed? Log in' (/login). Verified headless with CDP-mocked auth responses: not-confirmed, network failure, 429, not-confirmed, then a session went 4s, 4s, 8s, 16s, 4s and redirected to /. With not-confirmed then invalid_credentials, the screen shows 'Already confirmed? Log in'.
- 2026-12-29 bug_hunter: VERIFIED in code (e0827e1). Only invalid_credentials or the time cap stop polling, and then a 'Log in' link shows. Other errors back off (8s, 16s, capped at 30s) and polling slows to 15s after 2 min, which is fine for the /token budget. Visibility and online events trigger an immediate check, the busy guard prevents overlapping requests, and cleanup clears the timer and listeners.
- 2026-12-29 05:54 verifier: DONE (code). page.tsx:340-371: only invalid_credentials or POLL_MAX stops polling. Other errors back off with POLL_MS*2^n, capped at POLL_BACKOFF_MAX, and polling slows after POLL_SLOW_AFTER_MS. visibilitychange and online trigger an immediate tick, and give-up shows the Continue/Log in path.
