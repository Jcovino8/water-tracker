status: open
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts (startOfTodayISO ~111-118, used by fetchTodayEntries ~187)

## Problem
`startOfTodayISO()` subtracts the wall-clock time elapsed (h:m:s in TZ) from now. On DST-change days, wall-clock elapsed differs from real elapsed by one hour:
- Spring forward (2027-03-14, New York): the start is computed as 3/13 11:00 PM, so yesterday's 11 PM to midnight drinks appear in Today's log list.
- Fall back (2027-11-07): the start is computed as 1:00 AM, so drinks from midnight to 1 AM are missing from the list.
The server's today_oz (tally_day_in) is correct, so the list and the ring/total disagree all day. Undo and edit actions on those rows also look like today's.

## Repro
Run node with the function body copied, America/New_York:
`2027-03-14T14:00Z -> 2027-03-14T04:00Z (3/13 11:00 PM)` and `2027-11-07T14:00Z -> 2027-11-07T05:00Z (1:00 AM)`. Expected 05:00Z and 04:00Z respectively.

## Proposed fix
Compute the local midnight instant properly. Take Y-M-D in TZ, guess `Date.UTC(y,m-1,d)`, then correct by the TZ offset at that guess, and re-check once (the standard two-pass offset method). Alternatively, have the server return `today_start` (`(v_today::timestamp at time zone v_tz)`) in get_hydration_overview and filter with it. That's simplest and keeps client and server consistent.

## Acceptance criteria
- For both DST dates above, the start is exactly local midnight.
- The Today list total equals today_oz.

## Notes log
- 2026-12-29 bug_hunter: verified with a node simulation.
- 2026-12-29 patcher: fetchTodayEntries no longer uses startOfTodayISO (0088 residual). It is now unused by queries; the DST issue remains only for anything else that adopts it.
