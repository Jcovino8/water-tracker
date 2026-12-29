status: open
type: security
severity: P1
owner-role: patcher
files: instrumentation-client.ts, lib/analytics.ts, app/get-started/page.tsx

## Problem
PostHog is initialized with `defaults: "2025-05-24"`, which captures `$pageview` on every history change with `$current_url`, `$pathname` and `$referrer`. These URLs include secrets:
- `/nfc/<token>` (the bottle tag secret; anyone holding it can log drinks for that user) and `?picc_data=&cmac=` from secure tags.
- `/auth/callback?code=...`, `/reset-password` recovery params and `#access_token=` fragments.
- `fathom://` deep-link `next` params, group invite codes in `/groups/<id>` URLs.
Sending them to a third party is a security leak and contradicts the privacy policy ("basic app usage events"). Also `signed_up` sends `gender` to PostHog, which is not needed for analytics (5.1.1(iii) data minimization) and analytics.ts claims "no health values beyond ounces".

## Proposed fix
- Add `before_send` (posthog-js supports it) that rewrites `$current_url`, `$pathname`, `$referrer`, `$initial_current_url`, `$initial_referrer`, `$set`/`$set_once` url props: replace `/nfc/<anything>` with `/nfc/:token`, `/groups/<id>` with `/groups/:id`, strip all query strings and hash fragments (or allowlist `via`, `fill`).
- Remove `gender` from the `signed_up` event.
- Optionally: `capture_pageview: "history_change"` stays; set `persistence: "localStorage"` (no cookies) since there is no cookie banner.

## Acceptance criteria
- Visit /nfc/abc123?picc_data=x&cmac=y and /auth/callback?code=z in dev: the payload POSTed to /ingest contains no `abc123`, `picc_data`, `cmac`, `code=`, `access_token`.
- `signed_up` has no gender property.
- tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed.
