status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts:7-12, components/app-shell.tsx:72, app/(app)/page.tsx:93-97, lib/tally.ts:188-193

## Problem
Two related problems keep the device time zone and `profiles.timezone` out of step for travelers:

1. Frozen time zone. `TZ` (lib/tally.ts:7) is computed once when the module loads. On iOS the Capacitor web view stays in memory for days, so after a flight the app keeps using the old zone until it's killed. `syncTimezone()` runs only once, at sign-in in app-shell (line 72), and never on resume or visibilitychange. So `todayYMD()`, `nowInTZ()`, entry times and the server's `local_day` all stay on the old zone.
2. Race on the first open after travel. `syncTimezone()` is fire-and-forget (app-shell.tsx:72), and Today's `load()` starts at the same moment. `get_hydration_overview` and `refresh_my_goal` can run on the old zone, so Today shows the previous zone's day until the next refresh. Worse, `fetchTodayEntries` filters on the client's `todayYMD()` (new zone) while the server stamps `local_day` from `profiles.timezone`. If the sync hasn't landed, a log made in that window gets the old zone's day and disappears from Today right after logging.

## Repro
1. Code path: app-shell.tsx:72 `syncTimezone();` is not awaited, and the children mount and call `load()` in the same tick. lib/tally.ts:7 is a module-level const.
2. In Chrome DevTools, open Sensors and set Location to Tokyo with the session open (the page isn't reloaded). `TZ` keeps the old value, `todayLabel()` doesn't change, and nothing calls set_my_timezone (watch Network).
3. For the race, throttle the network and reload with a new zone. Requests to `get_hydration_overview` can finish before `set_my_timezone`.

## Proposed fix
1. Make the zone live: `export const deviceTZ = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";` and use it everywhere `TZ` is read (lines 11, 100, 106, 113, 118, 126).
2. In app-shell, `await syncTimezone()` before `setSession(...)`. It takes about 7 ms since 0086. Also call it from a visibilitychange or `App.resume` listener when `deviceTZ()` differs from the last value synced. If it changes, dispatch an event such as `tally:tz` that Today, Trends and Crew already reload on (or reuse visibilitychange).
3. Optional: have `fetchTodayEntries` read the server's day (`today` from overview, or `public.tally_today()`) instead of the client's `todayYMD()`, so client and server agree even if a sync fails.

## Acceptance criteria
- Changing the system time zone and bringing the app to the foreground updates `profiles.timezone`, the Today date label and the day boundary without a cold start.
- On a cold open in a new zone, no Today request runs before set_my_timezone has resolved.
- A log made right after opening in a new zone shows on Today.

## Notes log
- 2026-12-29 bug_hunter: found reviewing the auth bootstrap in app-shell. Related: 0086 (speed, verified), 0088 (history frozen by local_day, verified) and 0012 (viewer time zone in get_crew).
- 2026-12-29 patcher: fixed. lib/tally.ts: TZ const replaced by live deviceTZ() (all 5 formatters plus the RPC). syncTimezone() now resolves 'changed', skips when the zone already matches, and is bounded at 3 s so a hung call can't block launch. components/app-shell.tsx awaits syncTimezone() before setSession (pages mount only after the profile zone is set), and a visibilitychange listener re-syncs and dispatches 'tally:tz' when the zone changed. app/(app)/page.tsx reloads and resets the clock on tally:tz (loadSeq from 0099 keeps the newest load). Option 3 (server day in fetchTodayEntries) not done; with the await it isn't needed. Trends and Crew still refresh on navigation only. Verified in headless Chrome with qa-patcher-28 (deleted). Cold open with device LA and profile NY: set_my_timezone LA finished at 4260 ms, and the first refresh_my_goal and overview started at 4273 ms or later; the label showed MONDAY, DEC 28. Then Emulation tz Tokyo plus visibilitychange: set_my_timezone Tokyo, a reload, label TUESDAY, DEC 29, profiles.timezone=Asia/Tokyo. A second resume made 0 set_my_timezone calls. No console errors; tsc and eslint clean.
- 2026-12-29 01:33 verifier: DONE (2 runs, fresh profiles, 430x932, qa-verifier-1, v0099.mjs). On cold open, set_my_timezone is the first REST call (68 ms), before refresh_my_goal and water_entries. CDP Emulation.setTimezoneOverride Asia/Tokyo plus visibilitychange re-synced (set_my_timezone, then a Today reload) and pace changed to the Tokyo afternoon state ('-78 oz Behind schedule' vs 'Day starts at 7:00 AM' in NY). A repeat resume made no set_my_timezone call. Switching back to NY re-synced, and the profile tz is America/New_York again. P3 nit, not blocking: the tz switch resume runs two Today loads (the tally:tz reload plus the existing resume reload).
