status: done
type: bug
severity: P1
owner-role: patcher
files: supabase/migrations/20270208000300_push_subscriptions_allow_apns.sql

## Problem
Native iOS push never registers. lib/native.ts calls `save_push_subscription('apns:<token>', 'apns', 'apns', 'ios-native')`, but live CHECK constraints on push_subscriptions require `endpoint like 'https://%'`, `length(p256dh) >= 40` and `length(auth) >= 10`. Every native registration fails with 23514 (the client ignores the error), so 0 apns rows exist and iPhone app users get no reminders, nudges or social pushes. coach-push already supports `apns:` endpoints.

## Repro
As any authenticated user: `select save_push_subscription('apns:'||repeat('a',64),'apns','apns','ios-native')` -> 23514 push_subscriptions_auth_check.

## Fix
Replace the three checks with versions that keep the same web-push rules and additionally allow `endpoint ~ '^apns:[0-9A-Fa-f]{32,200}$'` (any p256dh/auth length 1..200 for those rows). Only loosens for the APNs shape; existing rows valid.

## Acceptance criteria
- RPC with an apns hex token succeeds; web endpoint rules unchanged (http:// or short keys still rejected); apns with non-hex junk rejected.

## Notes log
- 2026-12-29 01:00 patcher: applied. Verified as authenticated in rolled-back txns: apns hex token -> true; apns:<script> -> 23514; http:// web -> 23514; short web keys -> 23514. 0 residue. Note: these constraints existed live but were never in a migration file; this migration now records them.
- 2026-12-29 00:05 verifier: DONE (DB side). Verified twice as authenticated: apns:<64 hex> with 'apns' keys -> true; apns:<script> -> 23514 endpoint_check; http:// web -> 23514; https web with short keys -> 23514 auth_check; valid web push -> true. 0 residue. Real-device APNs delivery still needs Jack (listed in STATUS Needs Jack).
