status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/coach/page.tsx

## Problem
Coach has an empty state with 4 static suggestions (app/(app)/coach/page.tsx lines ~11-15), but: (a) they are static, so a day-1 user with no data sees "When do I usually fall behind?" and "I forgot to log a 24 oz bottle yesterday afternoon" (they didn't exist yesterday; bottle size is hard-coded 24); (b) once any history exists (demo account) there are no suggestions at all, just the composer. Best-in-class assistants (Oura Advisor, WHOOP Coach) keep 3-4 context-aware chips available. REVISED 2026-12-29 00:05: keep the existing empty-state block; make the list data-aware and also show it as a chip row above the composer when history exists.

## Spec
Show a horizontally scrollable chip row directly above the composer when the input is empty and the last message is not a pending request. Tapping a chip sends it immediately (one tap, no edit step).
Chip set chosen from real state (client has overview via fetchOverview or reuse what coach page loads):
- Always: `How am I doing today?`
- If todayOz < goal: `What should I drink next?`
- If streak > 0 and goal not met: `Will I keep my streak?`
- If first_day is null or within 3 days: `What can you do?`
- If any day in last 2 looks under-tracked: `Fill in what I drank yesterday`
- `Remind me at 3 PM`
- Bottle size in any fill-in suggestion must use the user's primary bottle size, never a hard-coded 24.
- Drop `When do I usually fall behind?` / `What's my worst day of the week?` until the user has logged on >= 3 days (matches the 'Learning your rhythm' rule elsewhere).
- If today_adjustments non-empty: `Why did my goal change?` (coach must answer in words, not formulas)
Max 4 chips, in the order above. Chip style: glass pill, 36 px tall, 14 px text, `bg-surface-2 border border-line`.
Empty conversation state (no messages): keep the existing center block (title/body as is) but feed it the same data-aware list instead of the static array. For reference, the earlier proposed block was with Moji `sparkle`, title `Your hydration coach`, body `It knows your goal, logs and rhythm. Ask anything, set a reminder, or tell it what you drank.` plus the chips.
Loading (sending): chips hidden. Error sending: existing error handling; chips return.

## Acceptance criteria
- Fresh account sees the empty state + chips; tap sends and gets a reply.
- Demo account sees chips above composer under the history.
- Never more than 4 chips; no chip mentions a formula.

## Notes log
- 2026-12-28 23:59 design_scout: filed.
- builder: 9e5362a. starters(overview,hour) max 4; chip row above composer when history exists (hidden while sending/typing); empty state uses same list. Reminder chip becomes 'Remind me in an hour' after 3 PM, none after 8 PM. Shots: /tmp/overnight/builder/shots/t26qa_coach.png, t26empty_coach.png
- 2026-12-29 05:31 verifier: DONE. Tested in fresh profiles at 430x932 with coach-chat mocked at the network layer (Groq quota rule), so no live coach calls were made. qa-verifier-6 (fresh, 0 entries): consent card, then Allow, then empty state with 4 chips "How am I doing today? / What should I drink next? / What can you do? / Remind me at 3 PM". Tapping the first chip sends {message:"How am I doing today?"} and the mocked reply renders. The chip row stays (4) above the composer after the reply. qa-verifier-1 (has data, consented) shows 4 chips including "When do I usually fall behind?". No chip mentions a formula, and no !. Note: the demo account has no ai_consent_at, so it sees the consent card (correct for App Review), and the AC2 history case was checked on qa-verifier-1 instead. I left the demo untouched.
