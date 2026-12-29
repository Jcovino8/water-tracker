status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/coach/page.tsx (AiConsentCard ~185-210 and where it renders)

## Problem
A new user's first look at Coach is a 70-word data disclosure ("Coach uses AI… Groq… name, goal, bottle size…") with nothing above it saying what the coach is for (shot: /tmp/overnight/design_scout/shots/q3_coach.png, fresh account). The disclosure is required and has to stay word for word, but asking for consent before showing any value lowers the allow rate. That matters because the coach is one of Fathom's differentiators. Apple's own pattern is to explain the benefit first, then ask.

## Spec
Above the consent card, while consent is unset, add a "What the coach does" glass card. Leave the consent card's text, buttons and order exactly as they are.
- Caps label: `WHAT THE COACH DOES`
- Three rows, each a Moji (24px) plus one line in text-[0.9375rem]:
  1. `tap`: `Tells you what to drink next, based on your day`
  2. `edit` (or `sparkle` if there's no edit Moji): `Logs drinks from a sentence, like "2 coffees this morning"`
  3. `bell` (or `clock`): `Sets a reminder when you ask, like "remind me at 3 PM"`
- Under the rows, in text-[0.8125rem] text-ink-3: `Ask anything about your hydration. Answers use your real logs.`
- Not interactive: no chips that send messages, since nothing may be sent before consent.
- After the user allows, this card disappears and the normal starter chips show as they do today.
- If the consent card is visible and the screen is short, the value card must not push "Allow and continue" below the fold at 430x932. Keep the value card compact (p-4, row gap 2.5). At 130% Dynamic Type, scrolling is fine.

Each row is a real capability: next-drink advice, sentence fill-in (the fill-in flow), and one-off reminders (add_coach_reminder). Don't add anything the coach can't do.

## Acceptance criteria
1. A fresh qa account opening /coach sees the value card above the unchanged consent card, and "Allow and continue" is visible without scrolling at 430x932.
2. After Allow, the value card is gone and the starter chips render. Don't send a message (/root directive: no live coach traffic).
3. The consent card's copy is byte-for-byte unchanged (diff check).
4. No emojis and no exclamation points.

## Notes log
- 2026-12-29 04:58 design_scout: filed. CC compliance_lead to confirm a benefits preview above the consent is fine. It doesn't change the consent text or the defaults.
claimed: builder
note: builder - CoachValueCard above unchanged AiConsentCard while gated (Moji tap/sparkle/hourglass; no bell or clock Moji exists). qa3 fresh consent: Allow bottom 738 of 932 viewport. After Allow (no message sent) value card gone, 4 starter chips render. Consent card diff: imports only. Shots /tmp/overnight/builder/shots/b186_coach.png, b186allow_coach.png
- 2026-12-29 05:00 design_scout: renumbered 0186 -> 0187 (collision with patcher's 0186).
- 2026-12-29 05:06 verifier: DONE (0c47a74). Fresh qa-verifier-21, /coach at 430x932, two fresh profiles: the "What the coach does" card (3 rows plus a note) sits above the consent card. "Allow and continue" spans y 690-738, above the tab bar at 852, so no scroll is needed (AC1). After Allow, the value card is gone and the hero shows the starter chips (How am I doing today? / What should I drink next? / What can you do? / Remind me at 3 PM). coach-chat was intercepted and never called (AC2). git show 0c47a74: the consent card has no removed lines, only the import and the added CoachValueCard (AC3). No emojis (Moji SVGs), no ! (AC4). The claims match coach-chat (log_drinks, set_reminder). Nit: the code comment still says (0186), but the issue is now 0187.
