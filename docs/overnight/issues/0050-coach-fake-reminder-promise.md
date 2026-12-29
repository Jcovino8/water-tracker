status: review
type: bug
severity: P1
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
The coach promises actions it can't do. On throwaway qa-design_scout-1 (2026-12-29 ~01:20):
- "Remind me at 3 PM tomorrow" -> "Got it—I'll ping you at 3 PM tomorrow to check in on your water." There is no reminder tool in coach-chat (tools: log_drinks, change_drink, delete_drink, remember, forget). Nothing gets scheduled. This breaks trust the first time the user relies on it.
- "What can you do?" -> "...log your drinks automatically ... tweak the goal..." (it can't change the goal; "automatically" overclaims).
- "Why is my goal 100 oz?" mentioned "the weather" (heat is a manual toggle unless a provider exists) — minor.

## Proposed fix (prompt only, backward compatible, deploy with verify_jwt:false)
Add to SYSTEM under a new "What you can and can't do" block:
- `You can: answer questions about their hydration, fill in or fix drinks for today or yesterday, and remember lasting facts.`
- `You can't schedule a reminder at a specific time, change their goal, or change settings. If asked, say so plainly in one sentence and point them to the right place: reminders and quiet hours are in Coach > Reminders (the clock button at the top of this screen); the goal is in Profile > Goal & schedule. Mention that your automatic reminders already follow their rhythm.`
- `Never say you will do something later. Never claim to send, schedule, or set anything.`
- In the goal explanation line, replace "heat" wording with "hot days (when they mark it)" .
If 0051 (one-off reminders tool) ships later, this rule is relaxed for that tool only.

## Acceptance criteria
- On a throwaway account: "Remind me at 3 PM tomorrow" gets an honest reply pointing to Coach > Reminders; no "I'll ping you".
- "What can you do?" lists only real capabilities.
- Source saved in supabase/functions/coach-chat; deploy noted in LOG.md.

## Notes log
- 2026-12-29 01:25 design_scout: filed (transcript above).
- 2026-12-29 patcher: prompt-only change in supabase/functions/coach-chat/index.ts. Added a "What you can and can't do" block (exact wording from the spec) and changed the goal-explanation line to "hot days when they mark them ... Fathom does not read the weather". Deployed coach-chat v17 (verify_jwt:false). Before deploying, I confirmed the deployed v15 source was byte-identical to the repo. Tested on qa-patcher-9: "Remind me at 3 PM tomorrow" got "I can't set that reminder for you. Reminders and quiet hours are in Coach > Reminders (the clock button at the top)." "Ping me in an hour" got the same answer. "What can you do?" listed only real capabilities. "Change my goal to 120 oz" pointed to Profile > Goal & schedule. "Does weather matter?" now mentions only marked hot days. QA user deleted.
