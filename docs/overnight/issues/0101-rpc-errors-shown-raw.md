status: done
type: bug
severity: P3
owner-role: patcher
files: lib/tally.ts:388-393, lib/groups.ts:98, lib/groups.ts:110, lib/native.ts:124, lib/native.ts:304

## Problem
The shared social helper `rpc()` (lib/tally.ts:390) returns `error.message` unchanged as the error, and several screens print that string as is: FormSheet in the create and join group sheets, challenges, nudges, friend requests and group actions. `errorText()` (lib/tally.ts:129) already turns fetch failures into friendly copy, but these paths skip it. So users see:
- "TypeError: Failed to fetch" (Chrome) or "Load failed" (iOS WebView) when offline.
- Raw Postgres text, such as `invalid input syntax for type uuid: "x"` (seen 17x in today's Postgres logs), `permission denied for function ...` after a session expires, or `JWT expired`.

The same pattern is in lib/groups.ts:98 and :110 and lib/native.ts:124 and :304.

## Repro
1. Go offline (in DevTools, Network set to Offline), open Crew, then Join a group, enter any code, and tap Join.
2. The sheet shows "TypeError: Failed to fetch" instead of "Couldn't reach Fathom. Check your connection and try again."

## Proposed fix
- In `rpc()` and the other three helpers, return `{ ok: false, error: errorText(error) }`.
- Extend `errorText` so that, besides network failures, it maps SQLSTATEs that aren't user-facing (`22P02`, `42501`, `42883`, `PGRST*`, and JWT errors) to "Something went wrong. Try again." It should keep messages the server writes for users: P0001 messages raised by our functions, and the 42501 suspension message, which starts with "Your account is suspended".

## Acceptance criteria
- Offline join, create, nudge and friend request all show the friendly connection message.
- No raw SQL or PostgREST text reaches the UI.
- Intentional server messages still show: the suspension notice, cap and rate messages, and the challenge validation copy.

## Notes log
- 2026-12-29 bug_hunter: found while reviewing error handling across pages. The busy and disabled guards on these sheets are fine (no double-submit).
- 2026-12-29 patcher: fixed. errorText moved to new lib/errors.ts (re-exported from lib/tally.ts; native.ts can't import tally, which imports native). It maps network failures to the connection copy, JWT/PGRST301/303/28000 'not authenticated' to 'Your session expired. Sign in again.', and other PGRST*, raw SQLSTATE text and edge-function non-2xx to 'Something went wrong. Try again.' Kept: P0001 and 22023 messages, full-sentence intentional messages (suspension, 'Sign in again.'), and non-SQL errors such as GoTrue auth messages and plain Errors. Applied in rpc() (lib/tally.ts), lib/groups.ts:98/110, lib/native.ts:133/313. 18-case unit check via node strip-types all passed. Headless Chrome as appreview: /social?join=ZZZZZZ, network offline, Join shows 'Couldn't reach Fathom. Check your connection and try again.' No UI code compares raw error strings. tsc and eslint clean.
- 2026-12-29 ~06:50 bug_hunter: VERIFIED by code read. tally rpc() (line 410), groups.ts:99/111 and native.ts:134/314 all use errorText. errorText maps "Failed to fetch" and "Load failed" to the offline copy and PGRST* to the generic copy, and passes P0001/22023 through.
- 2026-12-29 05:49 verifier: DONE (code), with 0068 checked live: errorText is used for rpc() and the groups and native paths, and offline login shows the connection copy. Intentional P0001 messages still show: the suspension text came through create_challenge in my 0082 test today.
