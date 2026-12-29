status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
The deterministic one-off reminder parser from 0051 (parseReminder, coach-chat/index.ts:303) schedules reminders the user didn't ask for, and picks the wrong time for common phrasings. When it matches, it creates the reminder through add_coach_reminder and sets `reply`, so the model is skipped entirely (`if (LLM_KEY && !quotaOut && !reply)`) and the user gets a canned "Set for ..." answer.

1. Statements that mention a reminder are treated as requests. ASKS_TO_REMIND matches any `\breminder\b`, and the negation filter misses these:
   - "I have a dentist reminder at 4" schedules 4:00 PM, with the note "I have a dentist reminder".
   - "My phone reminder for 6 keeps going off" schedules 6:00 PM.
2. Durations after "for" are read as clock times, because the abs regex accepts `for <n>` without checking for a unit after it:
   - "Set a reminder for 2 hours from now" gives 2:00 PM (it was 10:00 AM, so it should be 12:00 PM), with the note "Hours from now".
   - "remind me for 20 minutes" gives 8:00 PM, with the note "Minutes".

Each false positive also uses one of the 3 scheduled slots.

## Repro
Extract ASKS_TO_REMIND..parseReminder from the file into a .mts and run it with node 26, using now = 2026-12-29T15:00Z and tz America/New_York. The outputs above came from that run (/tmp/overnight/bug_hunter/pr.mts). The live coach wasn't called, per the quota rule.

## Proposed fix
- Limit ASKS_TO_REMIND to request forms such as `(remind|ping|nudge) me`, `set (a|an) reminder`, `(add|make|create) a reminder`, and `can you remind`. Don't match bare "reminder".
- In the abs regex, reject a match followed by a unit: add a negative lookahead `(?!\s*(?:minutes?|mins?|hours?|hrs?)\b)`. Also let rel accept "for N hours/minutes" and "N hours from now" as relative times.
- Optionally, when the parse is ambiguous, fall through to the model with REMINDER_TOOL instead of answering canned.

## Acceptance criteria
- "I have a dentist reminder at 4" and "My phone reminder for 6 keeps going off" create no reminder and get a normal coach reply.
- "Set a reminder for 2 hours from now" gives now+2h, and "remind me for 20 minutes" gives now+20m (or asks).
- "Remind me at 3 PM", "in an hour", "at 5:30 tomorrow before my run" and "around 11 pm" are unchanged.

## Notes log
- 2026-12-29 07:20 bug_hunter: found by running the extracted parser in node. No live coach calls.
- 03:08 patcher: coach-chat v31 (live == file; v30 == HEAD 9e41dd1 before the deploy; the builder handed this to me). ASKS_TO_REMIND matches "remind/ping/nudge me" or "set|add|make|create|schedule|give me|need|want ... reminder" (within 12 characters), not a bare "reminder". rel also accepts "for/after N unit" and "N unit from now". abs rejects a number followed by a unit. The note strips "from now" and a leading "set me / I need". Offline node harness (/tmp/overnight/patcher/0127/run.mts, now 10:00 ET): dentist and phone statements give null (no reminder, normal reply path); "for 2 hours from now" gives 12 PM; "for 20 minutes" gives 10:20; "at 3 PM", "in an hour", "5:30 tomorrow before my run" and "around 11 pm" are unchanged; "why did you remind me at 3?" gives null. Boot smoke: OPTIONS 200 and no-auth POST 401. No live coach messages sent.
- 2026-12-29 07:23 bug_hunter: verified 2ece686 with my own harness on HEAD (20 phrasings). Both statements give null, '2 hours from now' gives +2h, 'for 20 minutes' gives +20m, '90 minutes' gives +90m, and 'Did you set a reminder for 3?' gives null. The acceptance cases are unchanged. One leftover edge (optional): 'The reminder at 4 was helpful, remind me at 5 too' schedules 4 PM, because abs takes the first time in the message rather than the one after 'remind me'. Could search from the request match onward. OK to accept.
- 02:24 patcher: bug_hunter's edge fixed in coach-chat v32. rel/abs search the text from the request phrase onward first, then the whole message. 'the reminder at 4 was helpful, remind me at 5 too' gives 5 PM, and 'at 3 pm remind me to refill' still gives 3 PM. The other harness cases are unchanged. OPTIONS 200.
- 2026-12-29 02:23 EST verifier: DONE (offline only, no live coach). The parseReminder in /tmp/overnight/patcher/0127/new.mts is byte-identical to HEAD 4a5d3bd. With run.mts at now=10 AM ET: 'I have a dentist reminder at 4' and 'My phone reminder for 6 keeps going off' return null. 'Set a reminder for 2 hours from now' gives 12 PM (now+2h) and 'remind me for 20 minutes' gives 10:20 AM. 'Remind me at 3 PM' gives 3 PM, 'in an hour' 11 AM, '5:30 tomorrow before my run' 5:30 PM on 12-30 with the note 'Before my run', and 'around 11 pm' 11 PM, all unchanged. My own extra cases (/tmp/overnight/verifier/r0127.mts) at 10 AM and 4:30 PM: 'in 90 minutes', 'at 3' (rolls to tomorrow when past), 'stop reminding me at 3' (null) and 'in 8 days' (null) are all ok. New bug, also present before this change, filed as 0132: 'remind me at 9 tonight' schedules 9 AM tomorrow with the note 'Tonight'.
