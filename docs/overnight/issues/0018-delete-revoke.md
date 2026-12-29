status: open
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
