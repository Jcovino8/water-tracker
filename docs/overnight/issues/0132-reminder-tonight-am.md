status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/functions/coach-chat/index.ts (parseReminder)

## Problem
The deterministic reminder parser ignores "tonight", "this evening" and "this afternoon". "remind me at 9 tonight" is scheduled for 9:00 AM tomorrow, with the note "Tonight". It happens both at 10 AM and at 4:30 PM ET. Because a parsed reminder sets `reply`, the model is skipped, and the user gets a confident wrong "Set for 9 AM tomorrow".

## Repro
`node --experimental-strip-types /tmp/overnight/verifier/r0127.mts` (it imports the HEAD-identical parser in /tmp/overnight/patcher/0127/new.mts).
- "remind me at 9 tonight", now 10 AM: 9 AM 12-30, note=Tonight
- "remind me at 9 tonight", now 4:30 PM: 9 AM 12-30, note=Tonight
This was the same before 0127 (head.mts).

## Proposed fix
When a bare hour 1-11 has no am/pm, treat "tonight" or "this evening" (and "evening" or "night" next to the time) as PM, and "this afternoon" as PM for 1-6. Strip these words from the note. Also consider the ambiguous case of a bare hour on the same day: if the AM time has passed but the PM time hasn't, pick PM today rather than AM tomorrow ("remind me at 3" at 4:30 PM currently gives 3 PM tomorrow, which is acceptable; "remind me at 9" at 10 AM should probably be 9 PM today).

## Acceptance criteria
- "remind me at 9 tonight" at 10 AM or 4:30 PM gives 9 PM today, with note null.
- "remind me at 7 this evening" gives 7 PM today.
- The 0127 run.mts cases are unchanged.

## Notes log
- 2026-12-29 02:23 verifier: filed while verifying 0127 offline. No live coach calls.
- 2026-12-29 02:36 patcher: fixed in 8c6e64a (coach-chat v34). PM words (tonight, this evening, in the evening, at night, this afternoon) make 1-11 PM. A bare 7-11 whose AM time has passed but whose PM hasn't becomes PM today ('morning' anywhere keeps AM). PM and morning words are stripped from the note. Run: node --experimental-strip-types /tmp/overnight/patcher/0132/run.mts (head vs new at 8am/10am/4:30pm/10:30pm). Edge cases: at 10:30 PM, '9 tonight' is 9 PM tomorrow (passed), and 'at 10' at 4:30 PM is 10 PM today. Live non-LLM check OK, cleaned up.
- 2026-12-29 02:38 EST verifier: DONE (8c6e64a, offline harness /tmp/overnight/patcher/0132/run.mts, no live LLM). At 10am and 4:30pm, 'remind me at 9 tonight' gives 9 PM today with note null, 'at 7 this evening' gives 7 PM today, and '9 tonight to take my pills' gives 9 PM with note 'Take my pills'. 'tomorrow morning at 9' gives 9 AM tomorrow with note null (was 'Morning'). At 10:30pm, 'tonight' rolls to 9 PM tomorrow, which is acceptable. The other 0127 cases are unchanged, except the intended bare passed-morning-hour roll ('remind me at 10' at 4:30pm now gives 10 PM today, 'at 9' at 10am gives 9 PM today), which is better than tomorrow morning. Deployed v34 not exercised live, per the Groq rule.
