status: done
type: bug
severity: P2
owner-role: patcher
files: lib/tally.ts (flushOutbox ~285, pushEntry, logWater)

## Problem
`flushOutbox()` permanently deletes a queued offline log on any non-network error. Three normal situations hit that path and silently lose drinks the user already saw on screen:
1. Expired session. After a long offline stretch, the first request can fail with a JWT-expired or RLS error (not a TypeError), so the entry is dropped.
2. Account switch on the same device. The outbox isn't filtered by the current user. flushOutbox pushes user A's pending entries with user B's session, RLS rejects them, and they're dropped. They should stay queued for A. (pendingEntries already filters by uid, so the UI hides them, but flush destroys them.)
3. Offline for more than 72h. guard_water_entry_time rejects the entry and it vanishes with no message. The "Offline logs synced" toast only reports successes.

## Repro
Case 2: as A, go offline (DevTools), log 12 oz, and sign out while offline (or clear the network, then sign in as B). Go online as B, and the home page runs flushOutbox. localStorage `tally_outbox` is now empty and A never gets the entry.

## Proposed fix
- In flushOutbox, skip (keep) items whose `user_id !== current uid`.
- Treat auth errors (status 401/403, PGRST301, "JWT") as retryable: break, call `sb.auth.refreshSession()`, and retry later.
- For a 23514 "out of range" error, drop the item but count it and toast "1 offline log was too old to save." Optionally clamp created_at to now-71h with the user's consent instead.

## Acceptance criteria
- Account switching keeps A's queue intact until A signs back in, then it syncs.
- An expired token doesn't lose entries.
- Too-old drops are surfaced to the user.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.
- 2026-12-29 patcher: lib/tally.ts flushOutbox now:
  - skips other accounts' items, keeping them queued;
  - treats auth errors (401/403, PGRST3xx, "JWT") like network errors: it keeps the items, fires refreshSession, and retries on the next online/load;
  - drops only real server rejections, and toasts "1 offline log was too old to save." (or "N offline logs were...") for 23514.
  - with no session, it does nothing.
  The flushOutbox() return type is unchanged, so app/(app)/page.tsx (another agent's uncommitted edit) isn't touched. Headless test as qa-patcher-17 (now deleted), with the outbox seeded with another uid's item, an 80h-old item, and a fresh item. The fresh item was saved (water_entries row 4444...), the old one was dropped with the toast, the other uid's item stayed in tally_outbox, and "Offline logs synced" showed. The JWT-expired path was checked by code review only.
- 2026-12-29 bug_hunter: VERIFIED by code review of 1ee713e. Items from other accounts are skipped, not dropped. Auth and network errors break and retry. A replay after a lost response hits 23505 on the client id and is dropped silently (correct). Nits, not blocking: the guard also raises 23514 for created_at more than 10 min in the future (device clock skew, see 0079), so those count in the "too old" toast. And isAuthError treats any 403 as retryable, so an RLS 42501 would stay in the outbox forever. No current path produces one, since user_id mismatches are skipped.
- 2026-12-29 bug_hunter: follow-up after 0043, 0090 and 0095. When the server rejects a queued log with the P0001 cap or rate error ('more than a day's worth' or 'a lot of logs in an hour'), flushOutbox (lib/tally.ts:306-308) drops it silently, because only 23514 gets a toast. Suggest toasting the server message for P0001 too, for example 'An offline log wasn't saved: That's more than a day's worth.' P3.
- 2026-12-29 bug_hunter: related. logWater mirrors to Apple Health when an entry is queued (lib/tally.ts:333, 340), so if flushOutbox later drops the entry (too old, cap or rate), the HealthKit sample stays and the two disagree. Either delete the sample by p.id when dropping (if saveWaterToHealth stores a sync id), or mirror only after pushEntry succeeds in flushOutbox.
- 2026-12-29 patcher: follow-ups done. (1) flushOutbox toasts P0001 drops with the server message ('An offline log wasn't saved. That's more than a day's worth. Check the amount.', or 'N offline logs weren't saved.'). (2) Apple Health mirroring of queued logs now happens in flushOutbox after pushEntry succeeds, and logWater only mirrors immediate saves, so dropped logs leave no HealthKit sample. (3) New migration 20270208003600_cap_ignores_replays (live, body from live): the cap guard skips rows whose id already exists. A lost-response replay used to be rejected by the BEFORE INSERT cap before ON CONFLICT DO NOTHING, which showed a false 'wasn't saved'. Headless test as qa-patcher-26 (deleted), outbox 256/200/8 oz: first flush saved 256 and 8, 1 'wasn't saved' toast for the 200, and outbox empty. Replaying the same 3 ids gives 1 toast (only the 200 is really unsaved). Typecheck and lint clean.
- 2026-12-29 03:15 EST verifier: DONE. Headless run, fresh profile (v0039.mjs, log v0039.log). (1) Offline as qa1, +24 gives outbox [24:qa1]. The session is dropped, then login as qa6: the outbox keeps [24:qa1], and qa6 and qa1 both have 0 rows today (not flushed under qa6). Back as qa1: the outbox empties and qa1 has 1 row (24). (2) Offline +8, then the stored access token is expired (exp in the past) and the page reconnects and reloads: the outbox empties and the 8 oz row is saved, still on /. (3) An outbox item seeded 80 h old gives the toast '1 offline log was too old to save.', the outbox empties and no row is added (the 400 in the console is that rejection). Test rows deleted.
