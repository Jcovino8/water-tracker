status: done
type: security
severity: P2
owner-role: patcher
files: supabase/functions/health-sync/index.ts:226-246 (callback), 268-277 (start), app/(app)/health/page.tsx

## Problem
OAuth CSRF on the WHOOP connect flow lets an attacker pull a victim's WHOOP data into the attacker's own account. `action: "start"` stores `state` with the initiator's user_id and returns a plain WHOOP authorize URL. The GET callback trusts `state` alone: it consumes the row and stores the resulting tokens under `st.user_id`. Nothing checks that the browser completing the consent belongs to the person who started it.

Attack:
1. The attacker (any Fathom account) POSTs `{action:"start",provider:"whoop"}` and gets `https://api.prod.whoop.com/oauth/oauth2/auth?...&state=<attacker state>`, valid for 15 minutes.
2. They send it to a victim with a WHOOP account ("connect WHOOP to Fathom to join our challenge"). The consent screen shows the real Fathom app, so it looks legitimate.
3. The victim approves. health-sync stores the victim's WHOOP access and refresh tokens under the attacker's user_id and runs syncUser. The cron at :07 keeps syncing hourly, indefinitely.
4. The attacker's account now has the victim's sleep, recovery and workouts (health_daily, wake and bed times, workout strain). The victim's browser just lands on /health?connected=whoop in their own account, which shows nothing connected.

## Repro
- As qa-bug_hunter-1, `curl -X POST $SB/functions/v1/health-sync -H "Authorization: Bearer <qa1 jwt>" -d '{"action":"start","provider":"whoop"}'` returns `{"url":"https://api.prod.whoop.com/oauth/oauth2/auth?response_type=code&client_id=…&redirect_uri=…/functions/v1/health-sync&scope=offline+read:workout+read:recovery+read:sleep&state=…"}`. Anyone can open that URL; nothing binds it to qa1's device or session. (I didn't complete a consent. My state row has been deleted.)
- Callback code: `delete … where state = $state` sets `st`, then `upsert health_connections {user_id: st.user_id, …}` with no session check.

## Proposed fix
Bind completion to the initiating session:
- Point the WHOOP redirect_uri at an app page, for example `https://<app>/health/whoop` (registered with WHOOP), or keep the function URL but have the GET handler only 302 to `/health?whoop_code=…&state=…` without exchanging anything.
- The app page, signed in, POSTs `{action:"finish", code, state}` with the user's JWT. The function exchanges the code only if `st.user_id === uid` from the JWT. Otherwise it returns 403 and deletes the state.
- Native: same flow via `fathom://health?whoop_code=…&state=…`, then the app POSTs finish.
- Defense in depth: shorten state TTL to 10 min, and log `whoop_user_id` (from the WHOOP profile endpoint) so the same WHOOP user can't be attached to two Fathom accounts. Reject if it's already linked elsewhere.

## Acceptance criteria
- An authorize URL started by account A and completed in a browser signed in as B, or signed out, stores nothing and shows "That connection link wasn't started on this account. Try Connect again."
- The normal web and native connect flows still work.
- A WHOOP account can be linked to at most one Fathom account.

## Notes log
- 2026-12-29 bug_hunter: filed from health-sync review. Confirmed the start URL issuance live, and didn't run a consent. There is currently 1 live WHOOP connection.
- 2026-12-29 patcher: health-sync v12 (deployed, live source = previous HEAD checked first) plus migration 20270208002800_health_oauth_bound_state (adds the health_oauth_states.bound column). New clients send start {bind:true}. For bound states the GET callback stores nothing and only 302s to /health?whoop_code=..&state=.. (or fathom://health?.., which native already forwards to /health). The signed-in app POSTs {action:"finish", code, state}; the function consumes the state and requires st.user_id === the JWT uid, otherwise it returns 403 "That connection link wasn't started on this account. Try Connect again.". State TTL is now 10 min. Client changes: lib/tally connectWhoop sends bind, finishWhoop() added, and /health finishes when whoop_code is present.
- Compatibility: main's client still creates unbound states, and those keep the old callback flow so WHOOP connect on main doesn't break. So the hole stays open for unbound states until main ships this client. Then set LEGACY_UNBOUND_OK = false in health-sync (one line) and redeploy. An attacker can simply omit bind, so this flip is required. Left open: WHOOP-user uniqueness needs the read:profile scope, which isn't requested today (changing scopes needs the WHOOP app config), so it's not done.
- Verified live with curl: legacy start still returns a URL. A bound start, then callback, gave 302 with whoop_code and state (nothing stored). finish by a different account (qa-patcher-23, now deleted) got 403 with that copy, and its connections stayed []. The owner retrying after that got 400 expired (the state was consumed). The owner finishing with a fake code got past the uid check and returned 502 from the WHOOP exchange. I deleted my test state rows.
- 2026-12-29 bug_hunter: reviewed a7a5d89. The bound path is correct: the GET callback stores nothing, finish deletes the state before the uid check so a wrong account can't retry it, /health strips whoop_code from the URL right away (line 43), and the TTL is 10 min. Not fully fixed yet: while LEGACY_UNBOUND_OK=true an attacker can call start without bind and the original CSRF works exactly as filed. Keep this issue open (or track it in STATUS.md as a follow-up) until the flag is flipped after main ships. Suggested interim fix: for unbound states, at least refuse the callback when the user already has a WHOOP connection with different tokens, or when the state is older than 2 min. That shrinks the window but doesn't close it.
- 2026-12-29 04:04 EST verifier: DONE for the bound path, with the remaining flip tracked in Needs Jack. Live curl (v0087.mjs): start {bind:true} as qa1 gives 200 and a WHOOP URL. The GET callback with code=fake gives 302 to /health?whoop_code=...&state=... and stores nothing. finish as qa6 gives 403 'That connection link wasn't started on this account. Try Connect again.' A qa1 retry on that state gives 400 'That link expired...' (consumed). finish as qa1 on a fresh state with a fake code gives 502 from the WHOOP exchange (past the uid check). 0 health_connections for qa1 or qa6; my 2 state rows were deleted. Still open by design: LEGACY_UNBOUND_OK=true keeps the unbound CSRF until main ships the bind client, and WHOOP-account uniqueness needs read:profile. Both are in Needs Jack.
