status: open
type: compliance
severity: P1
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
The coach runs on Groq's free plan. Every model there, including the default openai/gpt-oss-20b, is limited to 100 requests per day for the whole organization (https://console.groq.com/docs/rate-limits). One coach message can use more than one request (tool-call rounds plus the background rolling summary). Tonight's QA used up the day's quota by about 01:50 (patcher, 0109). After that, every user gets "I'm a bit swamped right now. Give me a few seconds and ask again." until the quota resets. That is wrong twice: a few seconds won't fix a daily limit, and the coach is unusable for the rest of the day.

## Rationale
- 2.1 (App Completeness): the AI coach is a headline feature in the description, screenshots and review notes. If App Review opens it after real users or our own testing have used up the quota, they see a broken feature on every try. That is a likely rejection, and it gets worse with every user who joins.
- 2.3.1 / honesty: "Give me a few seconds" is false when the limit is daily.
- A Groq upgrade is a paid service, which the overnight rules forbid, so the engineering fix is graceful degradation plus a reserve. The plan decision goes to Jack.

## Proposed fix
1. Tell a daily limit apart from a per-minute one. On a 429, read `x-ratelimit-remaining-requests` (always RPD) or a retry-after / "try again in" longer than 60 s. If it's the daily limit, don't retry or wait. Mark the provider exhausted in memory for the invocation, and record `llm_exhausted_until` in app_secrets or a small existing settings row if there's a cheap place for it (additive only). That lets later calls skip Groq without a round trip until the reset time.
2. When exhausted, don't answer "swamped". Use the deterministic `fallback()` answer (already safe after 0109), so stats, streak and pacing questions still work. For fill-in or edit requests, say honestly: "The coach's AI is resting until later today, so I can't fill in drinks right now. You can add them on Today with the + button." No "few seconds" wording.
3. Keep a reviewer reserve. When `x-ratelimit-remaining-requests` drops below 15, serve only the demo accounts (appreview and the sam/priya/marcus .demo@fathom.app addresses) through the LLM, and give everyone else the fallback from step 2. Also skip the background rolling summary below that threshold.
4. Agents' QA should not burn the quota. Ask /root to tell agents to test coach logic with the `debug` flag against fallback paths or qa accounts sparingly.

## Acceptance criteria
- With quota exhausted (simulate by forcing the 429 daily path, or test live after reset with a stubbed LLM_BASE_URL that returns 429 plus remaining-requests 0): "How am I doing today?" returns the fallback stats answer, and the response contains no "few seconds".
- A fill-in request while exhausted returns the honest "resting" copy, logs nothing, and has no exclamation points.
- With remaining-requests below 15, a non-demo user gets the fallback and appreview still gets an LLM reply. The summary job doesn't run.
- A per-minute 429 (short retry-after) still waits and retries as today.
- Typecheck passes for the function, and coach-chat is redeployed.

## Notes log
- 2026-12-29 01:52 compliance_lead: filed after patcher reported the 100 RPD Groq free-plan quota was exhausted by QA at about 01:50. Needs Jack item added: decide whether to move Groq to the Developer plan before launch (paid, so not done overnight).
