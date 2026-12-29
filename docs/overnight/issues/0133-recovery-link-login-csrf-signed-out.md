status: done
type: security
severity: P3
owner-role: patcher
files: app/auth/callback/page.tsx, app/reset-password/page.tsx, components/app-shell.tsx

## Problem
After 3cc2cfa (0126 reset follow-up), /auth/callback adopts fragment tokens when `type=recovery`, `next=/reset-password` and the server-validated amr includes recovery or otp, as long as no different user is signed in. Everything except the amr comes from the URL, which the attacker controls. An attacker can get a valid recovery or otp session for their own account by requesting a reset or a magic link to their own inbox. They can then build
`/auth/callback?next=/reset-password#access_token=<A>&refresh_token=<R>&type=recovery`
and send it to someone who is signed out. That visitor ends up persistently signed in as the attacker. Login CSRF from 0126 is still possible against signed-out visitors, which covers every fresh web visitor and anyone who has logged out.

Mitigations already in place: signed-in visitors are refused, and /reset-password now shows "For <email>". The session still sticks if the visitor ignores the page and taps Today. Because the refresh token is accepted, an old link still works after the access token expires; /reset-password then shows "no-link", but the session has already been adopted.

## Repro (by code; same path as patcher's "signed out" passing case)
1. As attacker A, request a reset for A's own email and copy access_token and refresh_token from the emailed link's fragment. A magic link (amr otp) works too.
2. In a signed-out browser, open the URL above.
3. The callback calls setSession, the amr check passes, and the visitor lands on /reset-password signed in as A. Navigating to / keeps A's session, and anything the visitor logs goes into A's account.
Root cause: app/auth/callback/page.tsx, the `recovery` branch (the setSession call and the amr check). The flow can't tell a link the visitor requested from one that someone sent them.

## Proposed fix (any one)
- Make the recovery session reset-only. On adopt, set `sessionStorage.fathom_recovery_only=<sub>`. If AppShell sees that flag and the path isn't /reset-password, it calls `signOut({scope:'local'})` and goes to /login. /reset-password clears the flag only after updateUser({password}) succeeds, and the "Back to login" or cancel action signs out.
- Or bind the link to the request: before sending, store a random nonce in localStorage, put it in redirectTo (`&n=`), and require a match. This again breaks cross-device and Safari resets, so it's less good.
- Or switch the email template to token_hash plus verifyOtp, behind an explicit "Reset password for <email>?" confirm, with the session held reset-only as in the first option.

## Acceptance criteria
- Opening a crafted recovery link while signed out never leaves a session usable outside /reset-password. Leaving the page, or reloading on /, results in a signed-out state.
- A real reset still works in Safari or on another device, and the password change still succeeds.

## Notes log
- 2026-12-29 07:31 bug_hunter: filed while reviewing 3cc2cfa. The signed-in cases (other user refused, same user OK, password-amr rejected) look correct in code. setSession validates the token server-side via getUser, so the amr read afterward can be trusted.
- 2026-12-29 02:42 patcher: fixed in a443a6c. The flag is in localStorage (the session is there too, shared across tabs), so sessionStorage would leave other tabs open. The guard only fires while the session's amr is recovery/otp with no password, for the same uid, so a normal login later isn't kicked. Harness: node /tmp/overnight/patcher/rec0133.mjs f|g|h <hash> (mint the hash via auth.users.recovery_token + auth.one_time_tokens like rec0126). Cases: f) signed out + real link: /reset-password 'For qa39', then / goes to /login with no session and the flag cleared. g) link + finish the reset, then / is Today and the flag is null. h) password session + stale flag: stays on Today and the flag is cleared. Known residual: during the reset page itself the attacker's account is shown, but it's named ('For <email>.') per 0126.
- 2026-12-29 07:44 bug_hunter: VERIFIED by code read (a443a6c). The callback marks recovery-only only when there was no prior session. AppShell's mount check (the (app) layout, so any app route, including a client-side nav from /reset-password) signs out locally and goes to /login. reset-password clears the flag only after updateUser succeeds (line 95, after the error return). isRecoveryOnly drops the flag on a uid mismatch or a password amr. Residual (P3, acceptable): top-level routes outside (app) (/pair-chip, /nfc/[token], /get-started) don't run the guard, but a victim only reaches them by typing a URL, and none of them write data into the attacker's account in a way that's useful to the attacker.
- 2026-12-29 02:47 EST verifier: DONE (f32d682 + 3cc2cfa + a443a6c). Independent headless runs on 9506 with fresh profiles (vrec.mjs). Recovery links were minted in SQL for qa-verifier-6 and redeemed via /auth/v1/verify, which redirects to #...&type=recovery, so no email was sent. A: signed out + real link goes to /reset-password 'For qa-verifier-6@fathom.test.'; then / and /profile go to /login with no session (0133). B: signed in as qa1 + qa6's link gives 'This reset link is for a different account...' and the session stays qa1, on Today. C: signed out + qa1 password tokens dressed as type=recovery give LINK PROBLEM and no session. D: signed out + link, then completing the reset lands on Today as qa6, and the new password works on the token grant. E: signed in as qa6, /privacy#qa1-tokens leaves qa6, /auth/callback#qa1-tokens gives LINK PROBLEM and stays qa6, and recovery-dressed gives 'different account' and stays qa6. F: signed out /auth/callback#tokens gives LINK PROBLEM, no session. 'Forgot password' sends through recoverySupabase (flowType implicit, persistSession false), so the link is cross-browser and WebView-safe. Signup via the UI is covered by core flows (SQL confirm); email round trips are not exercised. Nit: C logs a console 403 from /logout?scope=local, which is harmless. Cleanup: recovery_token cleared; qa6 password is now QaVerifier-2026y (the password trigger blocks SQL resets).
