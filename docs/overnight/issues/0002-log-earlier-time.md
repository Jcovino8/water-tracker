status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/manual-log/page.tsx, lib/tally.ts
## Problem
The Log screen always stamps drinks "now". People routinely forget to log a bottle and catch up later; the only path today is asking the coach in free text. The server already accepts manual entries up to 72 h old (trigger in 20270103000000_challenges_nudges.sql), so this is a pure UI gap.

## Spec
- New "When" row on the Log screen under Drink: chips `Now` · `30 min ago` · `1 hr ago` · `Earlier…`.
- `Earlier…` opens the standard Sheet: Segmented Today / Yesterday + native time input + Done. Future times are rejected inline.
- Selected custom time shows on the chip (e.g. "Yesterday 3:15 PM"). Button copy reads "Log 24 oz at 3:15 PM" when not now.
- `logWater` gains optional `at: Date` (clamped: not in the future, not older than 71 h); offline outbox keeps the chosen time.
- Toast: "+24 oz logged for yesterday" when backdated to yesterday.
- No DB change.

## Acceptance
- Logging "1 hr ago" creates an entry with created_at ~60 min earlier and appears in today's Activity at that time.
- Yesterday entry does not change today's total and shows in Trends for yesterday.
- Future time cannot be submitted.

## Notes log
- 2026-12-28 builder: filed + claimed.
- 2026-12-29 builder: implemented. `logWater({at})` in lib/tally.ts (clamped to [now-71h, now], exported MAX_BACKDATE_MS, analytics `backdated` flag). Log screen: When row (Now / 30 min ago / 1 hr ago / Earlier), sheet with Today/Yesterday + time, inline errors for future and >3 days, button + toast copy reflect the time. Verified on qa-builder-1: "1 hr ago" stored exactly 60 min back; Yesterday 2 PM stored 2026-12-27 14:00 local and did not change today's total; 23:59 today rejected. Shots: /tmp/overnight/builder/shots/b0002c_manual-log.png, q5future_manual-log.png, q6_manual-log.png, q7_manual-log.png.
- 2026-12-29 00:10 verifier: DONE. Verified twice (fresh profiles, 430x932) on qa-verifier-1 just after midnight: '1 hr ago' stored exactly 60 min back (23:02 for a 00:02 log), toast '+12 oz logged for yesterday', today's total unchanged; Today 11:59 PM -> 'That time hasn't happened yet.', sheet stays open; Yesterday 2 PM stored 2026-12-28 14:00 local, today unchanged; Today 12:01 AM shows in today's Activity; Trends shows Dec 28 total. Regression: home/social/coach render, 0 console errors. Nit (not blocking): button reads 'Log 12 oz · Yesterday 2 PM' rather than spec's 'at 3:15 PM'; fine.
