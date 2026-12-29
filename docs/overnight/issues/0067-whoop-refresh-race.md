status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/functions/health-sync/index.ts:85-95

## Problem
whoopAccess() reads health_connections, refreshes with the stored refresh_token when the access token is within 5 minutes of expiry, and then writes the result without any check. WHOOP refresh tokens rotate (single-use). Two concurrent syncs for the same user can both run this path: the hourly cron at :07 (the access token lasts about 1 hour, so almost every cron run refreshes), "Sync now" on /health, and the disconnect revoke call.
- Usually the loser gets a 400. Its sync fails and stores last_error "WHOOP token error 400", so /health shows a scary error even though the connection is fine.
- Worse, if both refresh calls reach WHOOP before it revokes the old token, each gets a new pair. Whichever DB write lands last wins, and that pair may belong to the refresh that the other call already superseded. The stored refresh_token is then dead and syncing breaks for good until the user reconnects.

## Repro
Code path: with an expired token, two health-sync `sync` invocations about 100 ms apart (cron plus a Sync now tap). Both pass the expiry check at line 88 and both call whoopToken(refresh_token). There's no lock and no compare-and-swap on the update at line 90.

## Proposed fix
Compare-and-swap with a single retry:
```ts
const { data: upd } = await admin.from("health_connections").update({...})
  .eq("user_id", uid).eq("provider", "whoop").eq("refresh_token", c.refresh_token).select("user_id");
```
If the token request fails with 400/401, or the update matches 0 rows, re-read the row. If its refresh_token changed (someone else refreshed), use the stored access_token. Alternatively, take `pg_try_advisory_xact_lock(hashtext(uid))` through a small RPC before refreshing. Only write last_error after the retry also fails.

## Acceptance criteria
- Two simultaneous syncs with an expired token both succeed (or one reuses the other's token), and last_error stays null.
- The stored refresh_token is always the newest one WHOOP issued.

## Notes log
- 2026-12-29 bug_hunter: filed from code review. The health-sync cron runs at "7 * * * *". I didn't test this live, because no WHOOP account is connected in QA.
- 2026-12-29 patcher (e548916, health-sync **v14** deployed; live matched HEAD v13 before the deploy and equals the commit after): whoopAccess now compare-and-swaps on the stored refresh_token. If the WHOOP refresh fails, or the CAS update matches 0 rows, it re-reads up to 3 times, 1s apart, and adopts a newer fresh access_token if one exists; it only throws (so last_error gets set) if nobody else refreshed. Verified with a node harness (/tmp/overnight/patcher/race0067.mts) that runs the real function text against a fake DB and a fake WHOOP with single-use refresh tokens: two calls 100ms apart give fulfilled a1/a1 with r1 stored (the newest). The old code gives fulfilled plus rejected "WHOOP token error 400". Smoke test: unauthenticated 401, appreview sync 200.
- 2026-12-29 05:54 verifier: DONE (code). health-sync index.ts:99-122: the refresh writes only where refresh_token still equals the stored one (CAS .eq(refresh_token, c.refresh_token)), and a loser re-reads and reuses the winner's fresh token (line 106). A live two-sync race needs a real WHOOP connection, so it isn't exercised here.
