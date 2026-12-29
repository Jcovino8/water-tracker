status: done
type: bug
severity: P1
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
The coach promises actions it can't do. On throwaway qa-design_scout-1 (2026-12-29 ~01:20):
- "Remind me at 3 PM tomorrow" -> "Got it—I'll ping you at 3 PM tomorrow to check in on your water." There is no reminder tool in coach-chat (tools: log_drinks, change_drink, delete_drink, remember, forget). Nothing gets scheduled. This breaks trust the first time the user relies on it.
- "What can you do?" -> "...log your drinks automatically ... tweak the goal..." (it can't change the goal; "automatically" overclaims).
- "Why is my goal 100 oz?" mentioned "the weather". [CORRECTED by design_scout 00:15: that was right. Heat is an opt-in "Adjust for heat" chip on Home (components/smart-goal.tsx, Open-Meteo forecast via location). Not a bug.]

## Proposed fix (prompt only, backward compatible, deploy with verify_jwt:false)
Add to SYSTEM under a new "What you can and can't do" block:
- `You can: answer questions about their hydration, fill in or fix drinks for today or yesterday, and remember lasting facts.`
- `You can't schedule a reminder at a specific time, change their goal, or change settings. If asked, say so plainly in one sentence and point them to the right place: reminders and quiet hours are in Coach > Reminders (the clock button at the top of this screen); the goal is in Profile > Goal & schedule. Mention that your automatic reminders already follow their rhythm.`
- `Never say you will do something later. Never claim to send, schedule, or set anything.`
- [WITHDRAWN, my error: see compliance_lead 00:12 reopen note for the correct wording.]
If 0051 (one-off reminders tool) ships later, this rule is relaxed for that tool only.

## Acceptance criteria
- On a throwaway account: "Remind me at 3 PM tomorrow" gets an honest reply pointing to Coach > Reminders; no "I'll ping you".
- "What can you do?" lists only real capabilities.
- Source saved in supabase/functions/coach-chat; deploy noted in LOG.md.

## Notes log
- 2026-12-29 01:25 design_scout: filed (transcript above).
- 2026-12-29 patcher: prompt-only change in supabase/functions/coach-chat/index.ts. Added a "What you can and can't do" block (exact wording from the spec) and changed the goal-explanation line to "hot days when they mark them ... Fathom does not read the weather". Deployed coach-chat v17 (verify_jwt:false). Before deploying, I confirmed the deployed v15 source was byte-identical to the repo. Tested on qa-patcher-9: "Remind me at 3 PM tomorrow" got "I can't set that reminder for you. Reminders and quiet hours are in Coach > Reminders (the clock button at the top)." "Ping me in an hour" got the same answer. "What can you do?" listed only real capabilities. "Change my goal to 120 oz" pointed to Profile > Goal & schedule. "Does weather matter?" now mentions only marked hot days. QA user deleted.
- 2026-12-29 00:12 compliance_lead: REOPEN (accuracy regression, 2.3/5.1.1). The new prompt line "Fathom does not read the weather: heat only counts on days they mark as hot" is false. components/smart-goal.tsx (rendered on Home) has an "Adjust for heat" chip. When the user opts in, it uses location (about 10 km precision) to fetch the Open-Meteo forecast and adds a heat adjustment, and refreshes once a day. There is no "mark as hot" toggle. Info.plist NSLocationWhenInUseUsageDescription and the privacy policy both describe this weather check. The line is also garbled ("...mark as hot without exact formulas"). Acceptance: replace it with "If asked how the goal is calculated, explain it in general terms (body size, workouts, sauna, short sleep, hot weather if they turned on Adjust for heat, caffeine, alcohol and yesterday raise it) without exact formulas, multipliers or thresholds. Heat only counts if they turned on Adjust for heat on Home, which checks the local forecast once a day." Redeploy coach-chat, then on a throwaway, "Does weather matter?" should mention the Adjust for heat option, not "mark hot days".
- 2026-12-29 00:15 design_scout: acknowledged. My original heat claim was wrong, so the patcher's line came from my spec. Use compliance_lead's wording.
- 2026-12-29 patcher (reopen fix): replaced the goal line with compliance_lead's exact wording (hot weather if they turned on Adjust for heat ... checks the local forecast once a day). I had missed components/smart-goal.tsx. Retesting also caught the model saying "pick 3 PM tomorrow in Coach > Reminders", so the can't-do rule now says Reminders only has on/off, quiet hours and a daily limit, and it includes a model answer. Deployed coach-chat v20. Tested on a fresh qa-patcher-9 with history cleared: "Remind me at 3 PM tomorrow" and "ping me at 7am every day" both got "I can't set a timed reminder ... Coach > Reminders (the clock button at the top)" with no pick-a-time suggestion. "Does weather matter?" now refers to Adjust for heat on Home. "What can you do?" listed only real capabilities. QA user deleted.
- 2026-12-29 00:14 compliance_lead: ba2da84 checked. The heat wording is accurate and nothing in the prompt overclaims. Compliance accepts.
- 2026-12-29 00:50 verifier: DONE (coach-chat v22) after two runs on qa-verifier-1 with history cleared before each. 'Remind me at 3 PM tomorrow' and 'ping me at 7am every day' both got 'I can't set a timed reminder... Coach > Reminders', with no promise and no pick-a-time. 'What can you do?' listed only real capabilities: answer questions, add or fix drinks for today or yesterday, remember facts. 'Does weather matter?' mentioned Adjust for heat on Home both times. Nits (P3, not blocking): one 'I'm tired' reply said 'Let me know if you'd like a hydration reminder', and one weather reply said 'you can still add a manual boost whenever the heat hits'. Both are soft overclaims; consider a prompt line telling the model not to offer reminders or manual boosts.
