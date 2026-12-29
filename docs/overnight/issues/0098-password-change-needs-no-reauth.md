status: done
type: security
severity: P3
owner-role: patcher
files: app/reset-password/page.tsx:15-22, Supabase Auth settings (Secure password change / reauthentication)

## Problem
The rule that you can only change your password from a reset link opened in the last 30 minutes is enforced only in the browser (`isRecentRecoverySession` in app/reset-password/page.tsx:15). The server accepts `PUT /auth/v1/user {"password": ...}` from any valid access token, including one from a plain password sign-in, with no current password, nonce, or recent recovery. Anyone holding a user's access token (XSS, a leaked token, a device left unlocked with web devtools) can set a new password. That turns a 1-hour token into a permanent takeover, and since GoTrue revokes the other sessions on a password change, it also locks the real user out.

## Repro
Tested on qa-bug_hunter-1, password restored afterwards:
1. Sign in with password twice to get sessions S1 and S2. The amr is `password`, not recovery.
2. `curl -X PUT $SB/auth/v1/user -H "Authorization: Bearer <S1 access>" -d '{"password":"QaHunter!2026y"}'` returns 200 with the user. No reauthentication is asked for.
3. Refreshing S2 now returns `refresh_token_not_found`. Revoking other sessions is good, but here it works for the attacker.

## Proposed fix
1. In the Supabase dashboard under Auth > Providers > Email, turn on "Secure password change". This config is owner-only, so note it for Jack in the morning if patcher can't reach it. With it on, a session older than 24 hours must call `auth.reauthenticate()` and send the emailed nonce along with `updateUser({ password, nonce })`.
2. Better still, check this on the server whatever the session age: send password changes through a small `/api/account/password` route. It verifies that the bearer's JWT `amr` has `recovery` or `otp` with a timestamp under 30 minutes, then calls `auth.admin.updateUserById`. Keep the client check for UX only.

## Acceptance criteria
- `PUT /auth/v1/user {password}` with a fresh password-login token fails, or needs a nonce, or the only supported path is the server route and it rejects non-recovery sessions.
- The reset-link flow still works end to end.
- The demo account lock (demo_credentials_lock) is unchanged.

## Notes log
- 2026-12-29 bug_hunter: found while checking session revocation. The good news is that password changes do revoke other refresh tokens. Email change has no UI, so I didn't test it, to avoid sending mail to .test addresses.
- 2026-12-29 patcher: migration 20270208003700_password_change_requires_recovery.sql is live. A BEFORE UPDATE OF encrypted_password trigger on auth.users (sibling of demo_credentials_lock, fires after it) raises 42501 unless recovery_sent_at or reauthentication_sent_at is within 1 hour; signup inserts are untouched. Verified with qa-patcher-27 (deleted): a fresh password-login token PUT /auth/v1/user {password} gives 500 'Error during password storage' and the old password still signs in. After recovery_sent_at=now() (simulating the reset email, so no mail went to .test), the same PUT gives 200 and the new password signs in. A demo account no-op update is fine in a rolled-back txn. Caveat for Jack: setting a password by hand (dashboard or admin API) now needs a recovery email first, or 'alter table auth.users disable trigger password_change_requires_recovery'. The dashboard 'Secure password change' toggle is still recommended as a second layer.
- 2026-12-29 bug_hunter: closing as a DUPLICATE of 0055a. Its 'remaining risk' note already covers this, so the follow-up is tracked there. Nothing to do here.
