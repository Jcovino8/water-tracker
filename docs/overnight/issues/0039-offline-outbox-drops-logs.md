status: review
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
