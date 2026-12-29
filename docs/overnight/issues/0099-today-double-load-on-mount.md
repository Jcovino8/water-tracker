status: done
type: bug
severity: P3
owner-role: patcher
files: app/(app)/page.tsx:64-101

## Problem
Every time Today mounts, it runs its full `load()` twice at once. The effect at line 83 calls `onOnline()` when `navigator.onLine`, and onOnline ends with `load()`. The effect at line 93 also calls `load()`. Each load is `refresh_my_goal` plus 5 parallel queries (settings, overview(7), today's entries, profile, schedule). So a production cold open costs 12 requests where 6 would do, and dev StrictMode doubles that to 24.

`load()` also has no sequence guard. Whichever response lands last wins `setData`, so a slow early load can overwrite a newer one: a load started before a log, or a stale visibilitychange load landing after the tally:bottles refresh. The ring then briefly shows the older total until the next refresh.

## Repro
- Edge logs for 2026-12-29 05:35:06 UTC show 3 to 4 `POST /rest/v1/rpc/refresh_my_goal` calls in the same millisecond from one Today load (referer localhost:3000/, iPhone UA). The same burst pattern shows up for get_hydration_overview and get_my_schedule.
- Code: page.tsx:84-86 `if (navigator.onLine) onOnline();` → `load()`, plus page.tsx:95 `load();`.

## Proposed fix
1. On mount, only flush the outbox and don't reload; keep `load()` only in the `online` listener. For example, split it out: `const flush = async () => { if (await flushOutbox()) { toast(...); load(); } refreshPending(); }`, call `flush()` on mount, and call `onOnline = () => { flush(); load(); }` on the online event.
2. Add a request counter in `load`, `const seq = ++loadSeq.current;`, and after the awaits skip `setData` and `saveSnapshot` if `seq !== loadSeq.current`.

## Acceptance criteria
- A cold Today load in production makes exactly one refresh_my_goal and one get_hydration_overview call (two in dev StrictMode).
- Going offline and back online still flushes the outbox and reloads once.
- A slower, older load can't overwrite a newer one's data.

## Notes log
- 2026-12-29 bug_hunter: found from the burst pattern in the Postgres and edge logs. app_checkin also fires 2x per mount in dev, but it's idempotent (no state change when it shows the tour), so that's fine.
- 2026-12-29 patcher: fixed in app/(app)/page.tsx. On mount the outbox effect now only flushes, and reloads only if something synced. The online listener still flushes and then loads. load() has a loadSeq ref, so only the newest call writes state (stale results and stale errors are dropped). Headless Chrome as appreview on localhost:3000, preflights excluded: refresh_my_goal/water_entries/tracker_settings run 2x, matching get_habit_profile's 2x (one per dev StrictMode mount), so one load per mount, down from two. No console errors. tsc and eslint clean.
- 2026-12-29 01:33 verifier: DONE (2 runs, fresh profiles, 430x932, qa-verifier-1, v0099.mjs). After a settled login, a cold load of / mounts once: refresh_my_goal 2 and overview/water_entries x2 each, which is dev StrictMode doubling. There's no second load after the outbox flush. 0 errors. The Today page renders 0 of 112 oz with the normal content.
