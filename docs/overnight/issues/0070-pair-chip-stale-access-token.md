status: done
type: bug
severity: P3
owner-role: patcher
files: app/pair-chip/page.tsx:25,65,86,93,147,150

## Problem
/pair-chip reads the session once on mount and stores session.access_token in state. Every later call (register, reload tags, deactivate) sends that same token. Supabase access tokens expire after 1 hour. supabase-js refreshes its own session in the background, but the copy in state never updates. The pairing flow often has the user leave the page: they write the tag in NFC Tools on iPhone, or go find the bottle. If they come back more than an hour later, which is common when the PWA tab stays alive in the background, then:
- "Pair this bottle" fails with "Sign in to manage your bottles." even though they're signed in.
- Deactivate fails with "Couldn't deactivate that bottle."
Every other page uses the live client session, so it's only this page.

## Repro
Open /pair-chip, wait past the JWT expiry (or set the clock forward an hour in DevTools > Sensors and trigger a supabase-js refresh), then tap Pair. The API returns 401 and the page shows "Sign in to manage your bottles."

## Proposed fix
Drop the accessToken state. Add `const authHeader = async () => ({ Authorization: \`Bearer ${(await browserSupabase.auth.getSession()).data.session?.access_token ?? ""}\` })` (getSession refreshes when the token is expired), and use it in loadTags, registerBottle, and deactivate. On a 401, redirect to /login?next=/pair-chip.

## Acceptance criteria
- Pairing and deactivating still work after the page has been open more than an hour.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.

patcher (02:10): fixed. The accessToken state is gone. A module-level freshToken() calls browserSupabase.auth.getSession(), which refreshes an expired token, and register(), registerBottle() and deactivate() call it per request. The initial loadTags still uses the mount session. I didn't add the 401 to /login redirect, to keep the change minimal. Verified in headless Chrome as qa-patcher-39: after loading /pair-chip I pushed Date.now +2h in-page and clicked Register bottle. The POST's Authorization carried a refreshed token (tail 4MJrney02lzA, not the original ERPYJOvIKo3g). Without the fix it would reuse the mount token. Local /api/nfc/tags returns 500 for every request, because the dev server .env.local has no service key, so the end-to-end 200 needs the preview. Typecheck and lint pass.
- 2026-12-29 05:55 verifier: DONE (code). In pair-chip/page.tsx, register() (:87), registerBottle() (:141) and deactivate() (:204) each call freshToken() (:27, getSession refreshes an expired JWT) per request, and no accessToken state is left. The browser client has autoRefreshToken on, so getSession refreshes. A real >1 h wait wasn't run.
