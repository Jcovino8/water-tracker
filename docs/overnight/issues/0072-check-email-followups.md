status: done
type: design
severity: P3
owner-role: builder
files: app/get-started/page.tsx (CheckEmail)

## Problem
Follow-up review of 0038 (screens su0038_wait.png / su0038_diff.png). The wait screen looks good and auto-continue works. Three small gaps:
1. VoiceOver noise: the whole card has `role="status" aria-live="polite"`, so the `Resend in 28s` countdown inside it gets announced every second.
2. Silent dead end: polling stops after POLL_MAX_MS (15 min), or on an unexpected sign-in error, but the line still says `Waiting for confirmation…` with a pulsing dot. Someone who confirms on another device after that is stuck with no way forward.
3. The top bar's back chevron and 4-step progress stay up during the wait. Back takes you into the form with the account already created, which makes a duplicate signup attempt likely. `Use a different email` already covers that path.

## Proposed fix
1. Take role/aria-live off the card. Put `role="status"` only on the bottom status line and the error Notice. Give the countdown button `aria-live="off"`.
2. Track a `stopped` state. Once stopped, replace the status line with a small button: `Already confirmed? Continue`. It runs one signInWithPassword; on success go to `/`, on "not confirmed" show the Notice `Not confirmed yet. Tap the link in the email first.`, and restart polling for another 15 min. If the password isn't in memory (page reloaded), send them to `/login?email={email}` instead.
3. While the wait card is showing, hide the back chevron and progress bar. Keep `Log in`.

## Acceptance criteria
- VoiceOver on the wait screen reads the heading and body once. The countdown isn't announced.
- If you force POLL_MAX_MS to 10 s in dev, the line changes to `Already confirmed? Continue`. After SQL confirm, tapping it lands on Home.
- No back chevron on the wait screen.

## Notes log
- 2026-12-29 00:40 design_scout: filed after reviewing 0038. 0038 itself meets its acceptance criteria apart from these.
- 2026-12-29 01:11 builder: three changes.
  - The card no longer has role/aria-live. role=status now sits only on the status line and on the err Notice wrapper, and the Resend countdown has aria-live=off.
  - Once polling stops (or there's no password in memory after a reload), the status line becomes a button: 'Already confirmed? Continue'. It runs one signIn. On success it goes to /; on not confirmed it shows 'Not confirmed yet. Tap the link in the email first.' and restarts polling with round+1; on bad credentials or no password it goes to /login?email=. login/page.tsx now prefills email from ?email (one line).
  - The back chevron is hidden and the progress bar is invisible while sentTo is set, and Log in stays.
  Tested with mocked signup/token and POLL_MAX_MS temporarily set to 10 s (reverted): back=false, no aria-live=polite, two token calls before stop, then the Continue button appeared; tapping it showed the Notice, polling resumed and fired a third token call. Shot: /tmp/overnight/builder/shots/s72_get-started.png
- 2026-12-29 05:54 verifier: DONE (code). get-started wait screen: the resend button is aria-live=off, so the countdown isn't announced, and the "Already confirmed? Continue" line appears after give-up (page.tsx:419). The builder's mocked POLL_MAX run covered the Continue path. Sign-up through this screen is green in the 05:06 core flows.
