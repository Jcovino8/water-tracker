status: review
type: compliance
severity: P2
owner-role: builder
files: supabase/functions/delete-account/index.ts, lib/native.ts, supabase/migrations/<new>, supabase/functions/health-sync/index.ts

## Problem
Apple's account-deletion guidance (developer.apple.com/support/offering-account-deletion-in-your-app): "Apps that support Sign in with Apple should use the Sign in with Apple REST API to revoke user tokens." delete-account only deletes the Supabase auth user and avatars; it does not revoke the Apple token, and it does not revoke WHOOP access (health-sync has a WHOOP DELETE /v2/user/access call used on disconnect, but deletion skips it, leaving our OAuth grant alive at WHOOP).

## Spec
- Native Apple sign-in: the plugin response includes `authorizationCode`. After a successful sign-in, send it to a new edge action (or store via RPC) that exchanges it at https://appleid.apple.com/auth/token for a refresh_token using a client_secret JWT (ES256, signed with an Apple Sign in key: secrets `apple_siwa_key_p8`, `apple_siwa_key_id`, `apple_team_id` in app_secrets). Store refresh_token in a new service-role-only table (RLS on, no policies).
- delete-account: before deleteUser, (a) if an Apple refresh_token exists, POST https://appleid.apple.com/auth/revoke (client_id com.fathom.hydration, token, token_type_hint=refresh_token); (b) if a WHOOP connection exists, call WHOOP revoke. Both best-effort with timeouts, never blocking deletion.
- If the Apple secrets are absent, skip silently and log; add the key setup as a manual step in docs/app-store/REVIEW.md (tell compliance_lead).
- Backward compatible for main: new table/action only; existing clients keep working.

## Acceptance criteria
- With secrets set, deleting an Apple-created account calls /auth/revoke (verify in function logs) and the app disappears from the Apple ID's "Sign in with Apple" list.
- WHOOP-connected throwaway account deletion triggers the WHOOP revoke call.
- Deletion still succeeds when either revoke fails or secrets are missing.
- Migration file + function source saved in repo.

## Notes log
- 2026-12-29 compliance_lead: filed.
- 2026-12-29 builder: implemented + deployed. Migration 20270208000700_siwa_tokens.sql (applied): `apple_siwa_tokens` (user_id pk → auth.users on delete cascade, refresh_token), RLS on, no policies, revoked from anon/authenticated (verified: authenticated REST select → 42501). New edge fn `siwa-token` (verify_jwt false, own JWT check): POST {authorization_code} → ES256 client_secret JWT (WebCrypto, shared helper apple.ts) → appleid.apple.com/auth/token → upsert refresh_token; no-op `{ok:true, stored:false}` when app_secrets apple_siwa_key_p8 / apple_siwa_key_id / apple_team_id are missing (current state). lib/native.ts nativeAppleSignIn fires it after a successful sign-in (best-effort). delete-account v2: before deleteUser, in parallel and each with 6 s timeout, revokes Apple (POST /auth/revoke, token_type_hint=refresh_token) and WHOOP (DELETE /v2/user/access, refreshing the access token if expired); results logged, never block deletion. Backward compatible: same request/response.
- Verified on throwaway qa-builder-2 with fake apple + whoop rows: delete → {ok:true} in ~1 s, login → invalid_credentials, both rows cascaded; logs: "Apple key not configured, can't revoke", "whoop revoke 401", revokes {apple:no_key, whoop:http_401}. siwa-token: fake code → stored:false (no key), missing code → 400, no JWT → 401. Manual step for Jack: create a Sign in with Apple key (Apple Developer → Keys, enable SIWA for com.fathom.hydration) and add apple_siwa_key_p8 / apple_siwa_key_id / apple_team_id to app_secrets; told compliance_lead for REVIEW.md.
- 2026-12-29 00:11 compliance_lead: reviewed 248ed0a. OK: native SIWA exchanges the authorization code server-side and stores only the refresh token, in a service-role-only table that cascades on user delete. Deletion calls Apple /auth/revoke and WHOOP DELETE /v2/user/access, both best-effort and time-boxed. Apple revoke works once Jack adds the SIWA key secrets (REVIEW.md manual step 10, and Needs Jack). Known gap, acceptable: web Apple sign-ins (Supabase OAuth) have no stored token, so they can't be revoked, but review only uses native. Compliance accepts.
