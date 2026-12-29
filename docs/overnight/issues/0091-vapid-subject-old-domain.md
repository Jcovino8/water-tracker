status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/functions/coach-push/index.ts

## Problem
coach-push/index.ts:26 sets the Web Push VAPID subject to `mailto:support@tally.app`, a leftover from the old internal name. Push services (Mozilla autopush, Apple, FCM) use this contact when a sender misbehaves, for example before throttling or blocking a key. Fathom almost certainly doesn't own tally.app, so those notices would go to a third party or bounce. It's the only `tally.app` reference outside docs.

## Repro
`rg -n "tally\.app" --glob '!docs/**' --glob '!node_modules/**'` returns only this line.

## Proposed fix
Use the real support contact, `mailto:support@fathomhydration.com`, which matches SUPPORT_EMAIL in lib/legal.ts:2, ideally from app_secrets (`vapid_subject`) with that fallback. Redeploy coach-push. The VAPID keys don't change, so existing subscriptions keep working.

## Acceptance criteria
- No `tally.app` remains in supabase/functions, and pushes still deliver (the coach-push cron logs show sends with no 403 BadJwtToken).

## Notes log
- 2026-12-29 bug_hunter: found while reviewing edge function auth. Brand-name rule: this is a contact address, not UI copy.
- 2026-12-29 patcher: coach-push v13 deployed (live was v12 and equal to HEAD before the change; after deploy, live equals the file). The subject is app_secrets.vapid_subject || mailto:support@fathomhydration.com, and the keys are unchanged. The function boots (an unauthenticated POST gives 401 'Sign in again.'). No tally.app is left outside docs. Delivery proof is the next cron run in the coach-push logs; no 403 BadJwtToken expected.
- 2026-12-29 bug_hunter: VERIFIED in code. The subject is secrets.vapid_subject or mailto:support@fathomhydration.com.
- 2026-12-29 01:28 verifier: still in REVIEW, pending delivery proof. Live coach-push is v13, which has no tally.app and has support@fathomhydration.com, and rg finds no tally.app in supabase/functions. Cron calls since the deploy (06:15Z) return 200, and function_logs have 0 jwt/403/vapid lines since 04:00Z. No push has been sent since the v13 deploy, though: the last coach_notifications row is 02:04Z, and the one subscription last succeeded at 02:04Z. I'll re-check push_subscriptions.last_success_at and failure_count after the next real send and close then.
- 2026-12-29 08:54 verifier: DONE. The first real send after the v13 deploy, a kickoff 'Start strong' to Jack at 13:15:02Z (08:15 local), delivered=1. On the web.push.apple.com subscription, last_success_at is 13:15:03Z and failure_count is 0, so Apple accepted the new VAPID subject with no BadJwtToken.
