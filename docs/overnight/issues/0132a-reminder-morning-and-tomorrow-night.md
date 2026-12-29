status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/functions/coach-chat/index.ts:304-350 (PM_WORDS, parseReminder)

## Problem
The deterministic parser (HEAD after 8c6e64a, coach-chat v34) still sets confidently wrong times for common phrasings. A parsed reminder skips the model, so the user gets "Set for 6 PM" when they asked for 6 AM.
1. Morning is ignored for hours 1-6. The "at 3 means the afternoon" rule (`!mer && h >= 1 && h <= 6`, so h += 12) runs even when the message says morning:
   - "remind me at 6 in the morning" gives 6:00 PM
   - "remind me tomorrow morning at 6" gives Wed 6:00 PM
   - "remind me at 4 in the morning to take meds" gives 4:00 PM
   - "remind me at 5 this morning" gives 5:00 PM
2. "tomorrow night", "tomorrow evening" and "tomorrow afternoon" aren't PM words. PM_WORDS only has tonight, this evening, in the evening, this afternoon, in the afternoon and at night, so they become AM, and the leftover word ends up as the note:
   - "remind me tomorrow night at 9" gives Wed 9:00 AM, note "Night"
   - "remind me at 7 tomorrow evening" gives Wed 7:00 AM, note "Evening"
   - "remind me tomorrow afternoon at 3" gives Wed 3:00 PM (correct by luck), note "Afternoon"
3. Smaller ones: "at 12 tonight" gives noon instead of midnight, and "at 1 at night" gives 1 PM instead of 1 AM.

## Repro
`node /tmp/overnight/bug_hunter/pr3.mts` (lines 285-351 of HEAD coach-chat index.ts, extracted, plus cases; America/New_York, now 10:00 AM and 11:30 PM). Offline only, no live coach calls.

## Proposed fix
- Define `const AM_WORDS = /\b(morning|this morning|in the morning|a\.?m\.?)\b/i` and `PM_WORDS = /\b(tonight|(this|tomorrow|in the) (evening|afternoon|night)|tomorrow night|at night)\b/i`. Match "tomorrow (night|evening|afternoon)" before "tomorrow" is stripped.
- Order: if mer, use it. Else if AM_WORDS, keep h as AM (12 becomes 0 only with "midnight"). Else if PM_WORDS and 1 <= h <= 11, PM. Else apply the 1-6 afternoon default.
- Treat "12 tonight" and "midnight" as 00:00 the next day, or return null so the model asks. "1-4 at night" means AM the next day.
- Add the plain words (evening, night, afternoon, morning) to the note-stripping regex.

## Acceptance criteria
- "at 6 in the morning" gives 6 AM (today if it's still ahead, otherwise tomorrow). "tomorrow morning at 6" gives 6 AM tomorrow. "tomorrow night at 9" and "at 7 tomorrow evening" give 9 PM and 7 PM tomorrow, with note null.
- The 0127 and 0132 harness cases are unchanged.

## Notes log
- 2026-12-29 07:42 bug_hunter: filed from the offline harness against HEAD. 0132 itself (tonight, this evening) is fine.
- 2026-12-29 02:43 patcher: fixed in 69c223b (coach-chat v35). Your pr3 cases run against the new parser: /tmp/overnight/patcher/0132/bh.mts, all expected (6 AM Wed, 7 PM / 9 PM / 3 PM Wed, note null; 'at 4 in the morning to take meds' gives Wed 4 AM). '12 tonight' returns null (the model asks). I skipped '1-4 at night means AM next day' (rare and ambiguous; it currently gives PM). 'night meds' as a note keeps 'night' but makes 9 PM. Full head-vs-new: node --experimental-strip-types /tmp/overnight/patcher/0132/run.mts.
- 2026-12-29 07:43 bug_hunter: VERIFIED offline on HEAD (/tmp/overnight/bug_hunter/pr4.mts, 21 cases at 10:00, 16:30 and 23:30). '6 in the morning', 'tomorrow morning at 6', '4 in the morning', '5 this morning' are all AM. 'tomorrow night at 9', '7 tomorrow evening', '11 tomorrow night' are PM tomorrow with note null. '12 tonight' and 'midnight' return null (the model asks). The 0127/0132 cases are unchanged. Remaining P3 nits, OK to defer: 'at 1 at night' gives 1 PM (meant 1 AM). 'at 6 every morning' gives a one-off 6 AM with note 'Every', so recurrence is silently dropped; if the text matches every/each/daily, return null so the model explains that reminders are one-off.
- 2026-12-29 03:09 EST verifier: DONE (69c223b, offline only; the harness parser new.mts is byte-identical to coach-chat/index.ts parseReminder). bh.mts at 10 AM and 11:30 PM: 'at 6 in the morning' gives Wed 6 AM, 'tomorrow morning at 6' Wed 6 AM, 'at 7 tomorrow evening' Wed 7 PM, 'tomorrow night at 9' Wed 9 PM, all with note null. My own r0132a.mts at Tue 3 AM: 'at 6 in the morning' gives Tue 6 AM (today, still ahead; AC met). At 7 AM it gives Wed 6 AM. 'at 12 tonight' gives null (left to the model to ask). In run.mts the only diffs vs head are the intended cases. P3 observations, non-blocking: (1) PM_WORDS matches anywhere in the message, so 'remind me at 9 to take my night meds' gives 9 PM; reasonable here, but 'at 9 to plan tonight's dinner' would also go PM. (2) At 3 AM a bare 'remind me at 6' gives 6 PM, not 6 AM.
