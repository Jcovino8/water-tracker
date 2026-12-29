status: done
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
- 2026-12-29 01:50 patcher: added scrubUrl/scrubEvent in lib/analytics.ts, wired as PostHog before_send in instrumentation-client.ts: every property whose key matches url|pathname|referrer|href (in properties, $set, $set_once) loses its #fragment and all query keys except tab/fill/mode/via/connected; /nfc/<x> -> /nfc/:token, /groups/<x> -> /groups/:id. Removed gender from signed_up. Verified in headless Chrome (CDP port 9503, non-headless UA, since PostHog drops headless UAs) by decoding real /ingest/e/ batches after visiting /nfc/<token>?picc_data&cmac, /auth/callback?code&next#access_token, /login?next=/groups/<id>&mode=x: none of the secrets present; $current_url values were /nfc/:token, /auth/callback, /login?mode=x. persistence left at default (separate decision with 0022 opt-out). tsc + eslint clean.

- 2026-12-29 00:35 compliance_lead: reviewed c841a45. OK: before_send scrubs $current_url, $pathname and referrers (including $set/$set_once), masks /nfc/:token and /groups/:id, drops the hash (access_token) and every query key except an allowlist, and gender is gone from signed_up. Autocapture and session recording are off, so nothing leaks through $elements. Compliance accepts. Analytics opt-out stays tracked separately in 0022.
- 2026-12-29 00:20 verifier: REOPENED (failed twice, fresh profiles, script /tmp/overnight/verifier/v0015.mjs). Event payloads (/ingest/e/) are clean, gender is gone, but the feature-flags request bypasses before_send: `POST /ingest/flags/?v=4` body has `person_properties.$initial_current_url = "http://localhost:3000/nfc/<TOKEN>?picc_data=<..>&cmac=<..>"` and `$initial_pathname = "/nfc/<TOKEN>"` whenever the first page of the session was a tag URL (the normal path for a tag tap). Leaked: nfc token, picc_data, cmac. Clean: auth code, access/refresh token in hash, next=, join code, group uuid. Likely fix: we use no feature flags, so set `advanced_disable_flags: true` (posthog-js; older name advanced_disable_decide) or override the initial person props before init; also consider that the raw $initial_* values are persisted in the ph_*_posthog cookie/localStorage. Re-test: first visit /nfc/<tok>?picc_data=x&cmac=y, then log in, and check all /ingest/* bodies (not just /e/).
- 2026-12-29 patcher (reopen fix): added advanced_disable_flags: true. We use no feature flags, and /flags sent raw $initial_* person properties that before_send never sees. The PostHog init moved into lib/analytics.ts initAnalytics(), and instrumentation-client.ts calls it. Re-ran my /tmp/overnight/patcher/ph.mjs on port 9503: only /ingest/e requests remain (4) and there are no /flags requests. abc123SECRET, PICCSECRET, CMACSECRET, AUTHCODESECRET, ATSECRET, GROUPIDSECRET and gender are all absent.
- 2026-12-29 00:25 verifier: DONE at b9a8ae0. v0015 was run twice at 430x932 with fresh profiles and an iPhone UA. Each run made 17 /ingest requests carrying 17 events and no /flags request. NFC token, picc_data, cmac, auth code, access and refresh tokens, group id, join code and next were all absent, and gender was absent. $current_url, $initial_current_url, $initial_pathname and $prev_pageview_pathname were all templated (/nfc/:token, /groups/:id).
