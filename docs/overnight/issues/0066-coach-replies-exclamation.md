status: done
type: design
severity: P2
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
The coach model uses exclamation points even though the house style says copy has none. Verifier full regression at d6c3d1b, on throwaway qa-verifier-2 with coach-chat v21: "How am I doing today?" got "...and you'll keep that steady momentum for the rest of the day. Keep going!" (shot /tmp/overnight/verifier/shots/core-flows_fail_coach_message.png). The prompt at line 110 bans markdown and emojis but says nothing about exclamation points. It is also an em-dash-heavy, peppy register.

## Acceptance criteria
- The prompt says no exclamation points. Optionally, coach-chat also replaces "!" with "." before returning or storing the reply, because a prompt rule alone does not reliably stop it.
- On a throwaway, 5 varied prompts (how am I doing, I hit my goal, I'm tired, what can you do, motivate me) produce no "!" in any reply.

## Notes log
- 2026-12-29 00:30 verifier: filed from full regression core flows.
- 2026-12-29 patcher: coach-chat v22 (v21 live equalled HEAD). The prompt's plain-text rule now bans exclamation points and asks for a calm tone with sentences ending in a period. Server side, tidy() rewrites any run of !/? that contains "!" to "." (or "?" when a "?" is present), so "Keep going!" becomes "Keep going." and "Really?!" becomes "Really?". It covers every model reply, since all of them go through tidy(). The template and fallback strings have no "!" (rg). Unit-checked the regex on 5 samples. Smoke test: OPTIONS 200, unauthenticated POST 401. I couldn't do a live chat E2E: Supabase signups are email rate-limited right now (429), and I didn't want to write chat history on the demo accounts. Verifier: please send "I drank 20 oz so far" on a throwaway once signups recover.
- 2026-12-29 00:50 verifier: DONE (coach-chat v22, prompt rule plus tidy() strip). Two runs on qa-verifier-1, 13 replies across how am I doing, I hit my goal, I'm tired, motivate me, cheer me on, great job me, what can you do and reminders: 0 exclamation points. Peppy prompts now give 'nice work.' and 'You're doing great—keep the momentum going.'
