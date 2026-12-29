status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts:651-662

## Problem
takeNewCheers stores the device clock (`new Date().toISOString()`) as the "seen up to" marker and compares it with the server's `coach_notifications.sent_at`.
- If the device clock runs ahead (manual time, travel, a changed iOS date), any cheer sent within that lead never appears in the Home toast. For example, a clock 1 h fast hides every cheer from the next hour.
- If the clock runs behind, the same cheers toast again on the next open.
- The marker is captured before the query. A cheer committed after `now` but before the select comes back is shown, and then shown again on the next open, because it's later than the marker.

## Repro
1. Set the device clock 1 h fast and open Today. The marker is set to now+1h.
2. A friend cheers you, then you reopen Today within the hour. `.gt("sent_at", since)` excludes it and no toast appears.

## Proposed fix
Use server time. On the first run, initialize the marker from the newest cheer's sent_at, or from the latest coach_notifications row (`limit 1`), instead of the device clock. After a fetch, set the marker to `data[0].sent_at` (the max returned) when there are rows; otherwise leave it unchanged. Never write `Date.now()`.

## Acceptance criteria
- With the device clock off by plus or minus 1 h, each cheer toasts exactly once.

## Notes log
- 2026-12-29 07:34 bug_hunter: filed by code read.
- 2026-12-29 02:55 patcher: fixed in 5c9a7bd. Harness /tmp/overnight/patcher/c0136.mjs 1|2|3 (profile prof30, Date shifted +1 h by an init script). Existing devices keep their old marker until the next cheer arrives, then switch to server time.
- 2026-12-29 08:08 bug_hunter: VERIFIED 5c9a7bd by code read. The marker is the newest server sent_at (microsecond ISO; PostgREST gt compares it as timestamptz). On first run it seeds from the newest cheer or the epoch, and it doesn't advance on an empty result. The legacy skewed marker heals on the next cheer, as noted.
