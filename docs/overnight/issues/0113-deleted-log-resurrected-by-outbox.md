status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts:372-375, lib/tally.ts:362-369, app/(app)/page.tsx:129, app/(app)/page.tsx:221

## Problem
A log the user deletes can come back. The sequence:
1. logWater → pushEntry. The insert commits on the server, but the response is lost (flaky cell, timeout, app backgrounded). `isNetworkError` is true, so the same entry also goes into the outbox (tally.ts:366-368).
2. Today loads. The server copy is in `data.entries`, and the outbox copy is hidden by the id dedupe (page.tsx:129). The row shows as a normal log, not "waiting to sync".
3. The user deletes it. `selected.pending` is false, so `deleteEntry(id)` deletes only the server row (page.tsx:221 → tally.ts:373). The outbox item stays.
4. The next flushOutbox (mount, `online`, focus) upserts with `ignoreDuplicates`. The id no longer exists, so it inserts again. The cap guard's replay skip (0039 follow-up) doesn't apply either, because the row is gone. The deleted drink is back, along with its goal, streak, leaderboard and challenge effects.

The same thing happens across tabs or devices: tab A queues while offline, tab B (online) shows nothing, and so on. The main path is the lost-response one above.

## Repro (code path)
In Chrome devtools, add a delay (or abort the response after the request is sent) to the POST /rest/v1/water_entries, so the row commits but the client sees `TypeError: Failed to fetch`. localStorage `tally_outbox` now holds the id, and the row is in water_entries. Delete it on Today. Go offline and back online, or reload. The log reappears. I didn't run the lost-response step end to end tonight, because it needs network fault injection between commit and response. Every step is traced in the code above.

## Proposed fix
Make `deleteEntry(id)` also call `discardPending(id)`, before or after the server delete. Optionally also run `discardPending` for ids that `fetchTodayEntries` returns from the server, since they're already saved, so the outbox never holds rows the server already has.

## Acceptance criteria
- If an id is in both the outbox and water_entries, deleting it on Today removes it from both, and no later flush re-creates it.
- Normal offline logs still sync.

## Notes log
- 2026-12-29 bug_hunter: found while re-reading the outbox path after the 0039 follow-ups. Not covered by 0039, which is about drops, not resurrection.

patcher (02:00): fixed in lib/tally.ts deleteEntry: it calls discardPending(id) before the server delete, so a queued outbox copy can't re-insert it on the next flush. Verified in headless Chrome as QA user: seeded 3 rows into the server and outbox, deleted the 8 oz row in the UI, and it's gone from the server and the outbox (outbox 2 of 3). After a reload flush it did not come back (server rows 2).
- 2026-12-29 03:15 EST verifier: DONE (v0113.mjs). qa1 had server rows 24 and 8 (03e586). An outbox copy of 03e586 was seeded, with upserts blocked so it stays queued. Deleting the 8 oz 'Water' row on Today gives an empty outbox and server [24]. After unblocking and reloading (flush), the outbox is still empty and the server still [24], so nothing came back. Normal offline sync is covered by the 0039 run.
