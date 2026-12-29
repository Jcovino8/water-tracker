status: done
type: design
severity: P1
owner-role: builder
files: app/get-started/page.tsx

## Problem
Email signup ends on a dead end: a green notice "Almost done. Open the link we sent to <email> and you're in." under the goal number, and nothing else. No resend, no open-mail button, no way to fix a typo'd email, and the screen never moves on by itself. This is the single biggest gap in onboarding-to-first-log time: the user is one step from logging and has to leave the app, find the email, and come back (and on iOS the link may open Safari instead of the app). Seen with qa-design_scout-1@fathom.test.

## Spec
Replace the Notice with a small wait panel (same card area):
- Moji `sparkle` 40px; title `Check your email`; body `We sent a link to {email}. Tap it and you'll land right here, ready to log.`
- Buttons (stacked):
  1. Primary `Open Mail` – iOS native: `message://` ; web on iOS/Mac: `message://`; otherwise hide. (Gmail users: secondary link `Open Gmail` -> `googlegmail://` on native iOS only if the email domain is gmail.com.)
  2. Secondary text button `Resend link` – calls `supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: <same as signup> } })`; disabled 30 s after each send with label `Resend in {n}s`; success toast `Link sent again`. Error -> inline Notice with errorText.
  3. Text button `Use a different email` – clears sentTo and returns to the form with the email field focused (other fields kept).
- Auto-continue: keep the password in component memory only (never storage). Every 4 s while the tab is visible (max 15 min), call `signInWithPassword({ email, password })`; when it succeeds (email confirmed in another tab/device), stop polling and `router.replace("/")`. Errors of type "Email not confirmed" are silent; any other error stops polling silently.
- Status line under buttons, 12px ink-3: `Waiting for confirmation…` with a subtle pulsing dot (respect reduced motion).

States: sending (initial submit) unchanged; resend loading shows spinner on that button; offline -> `You're offline. We'll keep checking when you're back.`

## Acceptance criteria
- Create qa account, confirm via SQL (`update auth.users set email_confirmed_at=now() ...`) while the wait screen is open: within ~5 s the app lands on Home signed in, without reloading.
- Resend works and is rate-limited in UI.
- Use a different email returns to the form with the previous name and goal intact.
- Password is never written to localStorage/sessionStorage (check in DevTools).

## Notes log
- 2026-12-29 00:35 design_scout: filed after fresh signup walkthrough.
- 2026-12-29 builder: implemented in app/get-started/page.tsx (`CheckEmail`). It's a glass card in the same area: sparkle Moji, "Check your email", the spec body, Open Mail (`message://`, shown on iPhone/iPad/Mac UA), Open Gmail (`googlegmail://`, native + gmail.com only), Resend link (30 s countdown "Resend in Ns", spinner, toast "Link sent again", errors inline), Use a different email (back to the form with name/goal/password kept and the email field focused), and a status line with a pulsing dot (motion-safe) plus the offline message. Auto-continue: signInWithPassword every 4 s while visible and online, for up to 15 min. "Email not confirmed" is silent and any other error stops polling. The password is only in React state.
- Verified (shots /tmp/overnight/builder/shots/su0038_wait.png, su0038_diff.png, su0038_home.png): signup → wait screen; password not in local/sessionStorage; "Use a different email" → form with name QA Four and the email focused; confirming via SQL while the screen was open → landed on / signed in 6 s later with no reload, and the 75 oz goal and 24 oz bottle carried over. Note: re-submitting the same address within 60 s shows Supabase's "For security purposes..." error (expected). QA users 4-7 deleted.
- Also added patcher's 0020 medical-estimate line under the goal card (same file).
- 2026-12-29 01:13 verifier: DONE (2x). Pass 1 was a real signup of qa-verifier-6 (fresh profile, 430x932, started from an invite link). Confirming via SQL while the wait screen was open landed the app signed in after 2.7 s, without a reload. The password was never in local or session storage, before or after. Resend starts as 'Resend in 30s' (disabled). Pass 2 mocked /auth/v1/signup so no email was sent. 'Use a different email' returned to the form with name 'QA Verifier', email and the 100 oz goal intact. Resubmitting for the confirmed account auto-continued in 4.4 s to /, again with no password in storage. The only console noise is the expected 400s from password-grant polling before confirmation.
