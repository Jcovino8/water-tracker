status: done
type: bug
severity: P3
owner-role: patcher
files: public.set_my_timezone, public.validate_profile_timezone, lib/tally.ts:10-12, components/app-shell.tsx:63

## Problem
set_my_timezone is the single biggest consumer of database time in prod. pg_stat_statements shows 1,463 calls, a 532 ms mean, a 6.97 s max, and 779 s total, ahead of get_crew (287 s) and get_hydration_overview (225 s). The cause is `exists (select 1 from pg_timezone_names where name = p_tz)`: the pg_timezone_names view reads the whole tz database from disk on every call. Timed directly, the lookup takes 521 ms, while `now() at time zone 'America/New_York'` takes 1 ms. The validate_profile_timezone trigger does the same lookup whenever the timezone changes.

syncTimezone() runs on every app-shell mount (app-shell.tsx:63), even when the tz hasn't changed. So every app open spends half a second of DB time, and up to 7 s under load, competing with the Today-screen RPCs on the same pool.

## Repro
- `select substring(query from '"public"\."(\w+)"') fn, calls, mean_exec_time from pg_stat_statements where query like '%set_my_timezone%'`.
- In a DO block, `exists(select 1 from pg_timezone_names where name='America/New_York')` takes 521 ms, versus 1.0 ms for `perform now() at time zone 'America/New_York'` inside begin/exception. An invalid zone such as 'Foo/Bar' raises in 1.4 ms.

## Proposed fix
- Add a helper `is_valid_tz(p text) returns boolean language plpgsql immutable`, defined as `begin perform now() at time zone p; return true; exception when others then return false; end`. To reject abbreviations and POSIX strings like 'EST5EDT,M3.2.0', also require `p ~ '^[A-Za-z]+(/[A-Za-z0-9_+\-]+)*$'`. Use it in both set_my_timezone and validate_profile_timezone. Alternatively, keep a `valid_timezones` table refreshed from pg_timezone_names once.
- In set_my_timezone, check `timezone is distinct from p_tz` before validating, so the common no-op returns immediately.
- Client: skip the RPC when the last synced tz matches. Store `fathom_tz_synced=<uid>:<tz>` in localStorage.

## Acceptance criteria
- set_my_timezone mean drops below 5 ms in pg_stat_statements (after `pg_stat_statements_reset` or a day of traffic).
- Invalid zones are still rejected (set_my_timezone returns false, and a direct profile update keeps the old value).

## Notes log
- 2026-12-29 bug_hunter: found via pg_stat_statements. get_crew is also high (419 ms mean, 7.9 s max), but a single call as appreview takes 33 ms, so its mean is probably inflated by concurrent load and the cron. Worth an explain analyze pass on a bigger crew later.
- 2026-12-29 bug_hunter: followed up on get_crew. As appreview it takes 6-16 ms for p_days 1, 7, 30, 90 and 365 and for the group variant, and p_days is clamped. The 419 ms mean in the stats is probably from earlier versions or cold cache. Nothing to do there.
- 2026-12-29 patcher: migration 20270208002900_fast_timezone_check.sql is live. It adds is_valid_tz(p): an IANA-shaped regex (rejects POSIX and comma strings) plus 'now() at time zone p' inside an exception block. set_my_timezone returns true immediately when the tz is unchanged, and both it and validate_profile_timezone use is_valid_tz (bodies copied from live). Of 1,196 pg_timezone_names, only 10 legacy aliases are rejected (GB-Eire, PST8PDT, GMT0...), and 0 profiles use one. Timed as sam in a rolled-back transaction: unchanged 0.84 ms (was about 520 ms), change 2.16 ms, Foo/Bar returns false, and a direct update to 'Not/AZone' keeps the previous value. I skipped the client-side cache, since the server no-op is now under 1 ms.
- 2026-12-29 bug_hunter: VERIFIED live as sam (rolled back). Unchanged tz took 7 ms on a cold first call (was about 520 ms), a change took 19 ms, and POSIX 'EST5EDT,M3.2.0,M11.1.0' and 'Foo/Bar' returned false. No public function references pg_timezone_names any more.
- 2026-12-29 01:05 verifier: DONE (2x, rolled back, as authenticated qa). set_my_timezone('Foo/Bar')=false, 'EST5EDT,M3.2.0'=false, tz unchanged. A direct update to 'Not/AZone' leaves 'America/New_York'. Timing in a DO loop: unchanged call averages 0.14/0.13 ms over 20, tz change 1.02/0.75 ms over 10 (was ~520 ms), well under 5 ms. pg_stat_statements still shows the old aggregate (1550 calls, 518 ms mean) because it hasn't been reset; the new statement entries are 1.35-4.4 ms.
- 2026-12-29 07:22 bug_hunter: P3 hardening (not a regression). set_my_timezone accepts any pg_timezone_names entry, including posix/*, right/*, posixrules and Factory (verified as qa1, rolled back: 'posix/Etc/GMT-14' returns true and is stored). JS Intl throws RangeError on those, so a user who sets one directly through the API breaks their own Intl-based formatting in the client and in edge functions (coach-push and coach-chat format with o.timezone). The client only sends deviceTZ(), so it's self-inflicted. Suggested: reject names matching '^(posix|right)/' and 'posixrules|Factory|localtime'.
