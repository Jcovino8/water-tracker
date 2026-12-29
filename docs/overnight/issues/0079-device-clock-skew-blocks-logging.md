status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts:316-330 (logWater), public.guard_water_entry_time

## Problem
logWater always sends `created_at = new Date(Date.now()).toISOString()` from the device clock, even for a plain "log now" tap. guard_water_entry_time rejects manual entries more than 10 minutes in the future ("Entry time is out of range", 23514). A phone whose clock runs more than 10 minutes fast can't log a single drink. That happens with manually set clocks, some Android devices, and desktop PWAs on VMs. The error surfaces raw. If the save is queued offline, the flush hits the same rejection again on every retry. The NFC path is unaffected because the server sets the time.

## Repro
Set the system clock 15 minutes ahead (or in DevTools, override Date.now via a snippet), then tap a quick-add on Today. You'll see the error "Entry time is out of range". Verified the guard in a rolled-back insert as qa1: now()+3 days is rejected with 23514, and the 10-minute window is in the function source.

## Proposed fix
- Client: when `opts.at` is undefined and the request is sent online (not from the outbox), omit created_at so the column default now() applies. For backdated logs, send the offset instead of an absolute time (e.g. `minutes_ago`). Alternatively, compute `at` against a server time offset learned from the last response's Date header.
- Server (simpler and covers the outbox): in guard_water_entry_time, clamp `new.created_at := least(new.created_at, now())` when it's up to 12h in the future, and only raise beyond that.
- Map 23514 to a friendly message ("Check your phone's date and time.").

## Acceptance criteria
- With the device clock 15 minutes fast, a quick-add logs successfully at server time.
- Backdated logs still respect the 72h window.

## Notes log
- 2026-12-29 bug_hunter: filed from code review and a guard check.
- 2026-12-29 patcher: fixed server-side, which also covers outbox replays and old clients. Migration 20270208004200_clamp_fast_device_clock.sql (live) adds BEFORE INSERT trigger water_entries_a0_clock_clamp, which sorts before water_entries_aa_local_day so local_day uses the clamped time: created_at up to 12 h in the future becomes now(). The existing guard still rejects more than 12 h ahead or more than 72 h back. lib/errors.ts maps 23514 'Entry time...' to 'Check your phone's date and time, then try again. Logs can go back up to 3 days.' (The outbox already drops 23514.) lib/tally.ts logWater is unchanged; it has another agent's uncommitted edits. Verified: rolled-back test as authenticated with profile tz Asia/Tokyo. +15m and +11h (which would cross Tokyo midnight) were both stored at now() with local_day today; -71h was kept; +13h and -73h gave 23514. Live PostgREST insert as qa-patcher-36 (deleted) sent 06:48:57Z at 06:33:57Z and got 201 with created_at 06:33:57.
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted), as qa-verifier-1 authenticated. An insert with created_at now()+15 min is stored at now() (offset 0 s). now()-73h gives 'Entry time is out of range' and so does now()+13h, so the 72h window and future guard still apply.
