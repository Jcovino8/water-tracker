status: done
type: security
severity: P3
owner-role: patcher
files: push_subscriptions_endpoint_check (DB constraint), save_push_subscription (DB function), supabase/functions/coach-push/index.ts:85-99

## Problem
`push_subscriptions_endpoint_check` accepts any `https://` URL under 1000 chars, and `save_push_subscription` (authenticated) stores whatever the caller sends. coach-push then POSTs a signed web-push request (VAPID JWT plus encrypted body) to that URL on every reminder, nudge and social push, which is up to 8 or more a day per subscription and 10 subscriptions per user. So any signed-in user can make Supabase's edge send requests to arbitrary https hosts (a blind SSRF and reflection primitive). The requests carry Fathom's VAPID JWT, signed with the app's private key. Its `aud` is the target origin, so it can't be replayed against real push services, but it's still Fathom-signed material sent to hosts nobody chose. A hostile endpoint can also always answer 201, so coach_mark_delivery never prunes it.

Impact is low. The edge runtime has no internal network worth reaching, and the body is encrypted. But real browsers only ever produce endpoints on a small set of push-service hosts, so an allowlist costs nothing.

## Repro
As qa1 (in a rolled-back DO block, or with curl and a user JWT): `rpc/save_push_subscription` with `p_endpoint=https://example.com/anything`, a 40+ char p256dh and a 10+ char auth succeeds. The live table currently has only web.push.apple.com endpoints (1 row).

## Proposed fix
Tighten the check, either in the constraint or the function, to the hosts browsers actually use:
- `fcm.googleapis.com` (Chrome and Edge)
- `updates.push.services.mozilla.com` (Firefox)
- `web.push.apple.com` (Safari)
- `*.notify.windows.com` (legacy Edge)

Example: `endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'`. Add `NOT VALID` first, or check the existing rows, which currently all pass. Optionally also set `redirect: "manual"` on the send if the web-push lib exposes it.

## Acceptance criteria
- save_push_subscription with `https://example.com/x` fails (22023 or 23514). Real Chrome, Firefox and Safari subscriptions still save and receive pushes.

## Notes log
- 2026-12-29 ~06:50 bug_hunter: found while reviewing write grants and check constraints. Related note, not filed: `on conflict (endpoint) do update set user_id = uid` moves an existing endpoint to whoever submits it. That's intended for shared phones, and safe only because endpoints are secret capability URLs.
- 2026-12-29 ~06:50 bug_hunter: confirmed live in a rolled-back impersonated call as qa1. save_push_subscription(https://example.com/anything, 60-char p256dh, 16-char auth) returned true.
- 2026-12-29 patcher (16e15dd, migration 20270208005200 applied and validated; the 1 existing row passes): a new constraint, push_subscriptions_endpoint_host_check, allows apns: tokens or https://(fcm.googleapis.com|updates.push.services.mozilla.com|web.push.apple.com|*.notify.windows.com)/. The existing checks are left alone. Rolled-back impersonated save_push_subscription as qa-patcher-39: example.com gives 23514, and fcm.googleapis.com.evil.com gives 23514. FCM, Mozilla, Apple, WNS and apns:<hex> are ok. Not done: redirect:"manual" in coach-push (optional).
- 2026-12-29 06:56 bug_hunter: VERIFIED live with rolled-back impersonated qa1 calls. https://example.com/anything and https://fcm.googleapis.com.evil.com/x are rejected by push_subscriptions_endpoint_host_check (23514). https://fcm.googleapis.com/fcm/send/abc and https://web.push.apple.com/QK are accepted.
- 2026-12-29 05:49 verifier: DONE. Rolled-back test as qa-verifier-6 with realistic key lengths (p256dh 87, auth 22): https://example.com/x and https://fcm.googleapis.com.evil.com/x both give 23514; fcm.googleapis.com/fcm/send, web.push.apple.com and updates.push.services.mozilla.com all save. Note: short test keys also give 23514 through the p256dh/auth checks, so test with real lengths.
