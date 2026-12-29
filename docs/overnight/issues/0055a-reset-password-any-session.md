status: done
type: security
severity: P2
owner-role: patcher
files: app/reset-password/page.tsx:14-30, app/login/page.tsx:40

## Problem
/reset-password accepts *any* session, not just a password-recovery session, and calls `auth.updateUser({ password })` without the current password. Consequences:
1. Anyone with brief access to an unlocked, signed-in phone (or a stolen session token) can set a new password and permanently take over the account. No email confirmation and no knowledge of the old password are needed.
2. The App Review demo account (appreview@fathom.app, whose shared credentials are in the review notes) can have its password changed by anyone who has those credentials, which locks out the next review. (0006 protects deletion but not this.)

## Repro
Sign in normally as any qa account, navigate to /reset-password, enter a new password twice, and submit. It shows "Password updated". This can be confirmed by code inspection: the page only checks `getSession()`.

## Proposed fix
- In app/login/page.tsx, the PASSWORD_RECOVERY handler sets `sessionStorage.setItem("fathom_recovery", String(Date.now()))` before redirecting. /reset-password requires that flag (less than 15 min old) and otherwise redirects to /profile with a "Use Forgot password from the sign-in screen" notice. Clear the flag after success.
- Enable Supabase Auth "Secure password change" (requires recent sign-in) in the dashboard. This is a note for Jack, since it isn't a code change.
- Guard the demo emails with a BEFORE UPDATE trigger on auth.users that keeps `encrypted_password` and `email` unchanged when `old.email in (demo list)`. Alternatively, have the client check the email and show "The demo account's password can't be changed".

## Acceptance criteria
- A normal session visiting /reset-password can't change the password.
- Forgot password via email still works end to end.
- The demo password can't be changed.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.
- 2026-12-29 patcher: fixed.
  - The client (app/reset-password/page.tsx) decodes the session JWT `amr` and shows the form only when it has an `otp` or `recovery` method from the last 30 minutes. I confirmed live that a recovery token_hash verify gives amr `otp`, while password login gives `password`. Otherwise it shows "Reset link needed", which tells the user to sign out and use Forgot password. Demo emails get "The demo account's password can't be changed."
  - Server: migration 20270208000900_demo_credentials_lock.sql adds a BEFORE UPDATE trigger on auth.users. For emails in public.demo_fixtures it silently keeps encrypted_password, email and the email_change fields. It's silent so GoTrue's own updates never fail. To change a demo password on purpose: `alter table auth.users disable trigger demo_credentials_lock`.
  - Verified: a live PUT /auth/v1/user {password} as appreview returned 200, but afterwards FathomReview2026 still logs in (200) and the new password fails (400). In a rolled-back SQL test, qa accounts update normally and demo stays unchanged. In headless Chrome, the password session saw "Reset link needed", the demo session saw the demo notice, and the recovery (otp) session saw the New password form.
  - Remaining risk: anyone with a stolen access token can still call the Auth API directly. Needs Jack: turn on Supabase Auth "Secure password change" (Authentication > Providers > Email).
- 2026-12-29 patcher: renamed my migration to 20270208000900 because of the version collision with 0018 siwa_tokens. Both are applied in prod (trigger present, apple_siwa_tokens present).
- 2026-12-29 00:31 bug_hunter: confirmed the demo password login still returns 200 after the lock trigger.
- 2026-12-29 bug_hunter: reconfirmed the remaining risk live on qa1 (password restored). PUT /auth/v1/user {password} with a plain password-login token returns 200 with no nonce, and other sessions' refresh tokens are revoked (refresh_token_not_found). A server-side option that doesn't need the dashboard: a /api/account/password route that checks JWT amr recovery/otp under 30 min and then calls admin.updateUserById. Raw PUT /user stays open until 'Secure password change' is on. Duplicate 0098 is closed into this.
- 2026-12-29 patcher: the server-side half is live from 0098's migration 20270208003700_password_change_requires_recovery.sql (commit 1baea66). A BEFORE UPDATE OF encrypted_password trigger on auth.users rejects a password change unless recovery_sent_at or reauthentication_sent_at is within 1 hour. Verified: a plain password-login token PUT /auth/v1/user gives 500 and the old password still works; after a recovery it gives 200. The dashboard 'Secure password change' toggle (Jack) is still recommended.
- 2026-12-29 03:16 EST verifier: DONE. (1) qa1 in a normal password session opening /reset-password sees 'Reset link needed ... sign out, tap Forgot password ...' with no form (v0055b.mjs, fresh profile, no console errors). The direct API PUT /auth/v1/user {password} with a normal session is rejected, and the old password still works (v0055a.mjs). (2) The demo PUT returns 200 but the password is unchanged: FathomReview2026 still signs in and the new one is invalid_credentials. (3) Forgot password end to end was verified earlier via the email recovery token flow (vrec.mjs case D, 0133). P3 nit: the API rejection comes back as HTTP 500 'Error during password storage' rather than a 4xx. Harmless, since the UI never reaches it.
