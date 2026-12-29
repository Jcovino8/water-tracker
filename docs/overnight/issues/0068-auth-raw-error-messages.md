status: done
type: bug
severity: P3
owner-role: patcher
files: app/login/page.tsx:56-57,67, app/get-started/page.tsx:113, app/reset-password/page.tsx:85, components/oauth-button.tsx:51, components/report-sheet.tsx:41, lib/groups.ts:98,110

## Problem
The auth forms show the raw Supabase/GoTrue error message for anything they don't specifically map. auth-js doesn't throw on network failure; it returns AuthRetryableFetchError with the fetch error text (node_modules/@supabase/auth-js/dist/module/lib/fetch.js:28,37). So:
- Offline login or signup shows "Failed to fetch" (Chrome) or "Load failed" (Safari).
- A 5xx shows "HTTP 502" or "Internal Server Error".
- The login rate limit shows "Request rate limit reached".
- Signup with a long name (0061) shows "Database error saving new user".
- Signup on an existing confirmed email sometimes shows "User already registered".
The app already has errorText() (lib/tally.ts:125), which maps network failures to "Couldn't reach Fathom. Check your connection and try again.", but these paths skip it. forgot() and resend() also have no busy state, so they can be tapped repeatedly. The rate-limit mapping catches that, but the button gives no feedback while the request is in flight.

## Repro
1. In Chrome DevTools, set the network to Offline. On /login, enter an email and password and submit. The Notice says "Failed to fetch".
2. Signing up with a 61+ character name shows "Database error saving new user".

## Proposed fix
Add `authErrorText(err)` in lib (or extend errorText):
- status 0 or a fetch-failure regex gives the connection message.
- 429 or over_request_rate_limit gives "Too many tries. Wait a minute and try again."
- user_already_exists gives "That email already has an account. Tap Log in above."
- unexpected_failure or a 5xx gives "Something went wrong on our side. Try again."
- weak_password can pass through.
Use it at login:67, get-started:113, reset-password:85, oauth-button:51, and mailError's fallback. Route lib/groups.ts and report-sheet errors through errorText too. Give forgot/resend a busy flag on their buttons.

## Acceptance criteria
- With the network offline, login, signup, and reset all show the connection message, never "Failed to fetch".
- No raw GoTrue or Postgres strings appear in auth UI.

## Notes log
- 2026-12-29 bug_hunter: filed from code review and auth-js source.
- 2026-12-29 patcher: fixed. lib/errors.ts authErrorText(): status 0 or fetch failure gives the connection copy; 429/rate_limit gives 'Too many tries. Wait a minute and try again.'; user_already_exists/email_exists gives 'That email already has an account. Log in instead.'; unexpected_failure/5xx/'Database error'/'HTTP nnn' gives 'Something went wrong on our side. Try again.'; everything else goes through errorText (weak_password and invalid email pass through). Used at login (login, mailError fallback), get-started signup, reset-password (plus 'This reset link has expired...' for the 0098 trigger's 'Error during password storage'), and oauth-button. report-sheet uses errorText; lib/groups was done in 0101. forgot/resend have a 'mailing' busy flag (disabled, 'Sending…'). Verified: 8-case unit check; headless Chrome on /login offline, where Log in and Forgot password both show 'Couldn't reach Fathom. Check your connection and try again.' tsc and eslint clean.
- 2026-12-29 05:46 verifier: DONE. In fresh profiles with the context offline at the password step, both Log in and Forgot password show "Couldn't reach Fathom. Check your connection and try again." with no "Failed to fetch". authErrorText is used in login, get-started, reset-password and oauth-button. Note: one earlier run sent a single real reset email to qa-verifier-6@fathom.test (a fake domain) while online.
