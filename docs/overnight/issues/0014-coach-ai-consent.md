status: open
type: compliance
severity: P1
owner-role: patcher
files: app/(app)/coach/page.tsx, lib/tally.ts, supabase/functions/coach-chat/index.ts, supabase/migrations/<new>_coach_ai_consent.sql

## Problem
Guideline 5.1.2(i) (current text, last updated Oct 16, 2026): "You must clearly disclose where personal data will be shared with third parties, including with third-party AI, and obtain explicit permission before doing so." The coach sends the user's name, goal, bottle size, wake/sleep times, today's and yesterday's drinks, 14-day history, habit patterns, today's goal adjustments (including workout adjustments derived from HealthKit/WHOOP), saved coach memories and the message text to Groq (third-party LLM, supabase/functions/coach-chat). There is no disclosure or permission step anywhere in the app before the first message. Only Terms mention "uses AI". This is a likely rejection.

## Repro
New account → Coach tab → type a message → it is sent to Groq with no prompt.

## Proposed fix
- First time the coach is opened (and before any send, including starter chips and `?fill=` mode), show a consent card/sheet in the coach screen:
  Title: "Coach uses AI"
  Body: "To answer, Fathom sends your messages and your hydration data (name, goal, drinks, patterns, goal adjustments and what the coach remembers) to Groq, an AI provider. Groq doesn't use it to train models. You can turn this off any time in Coach settings." Link to /privacy.
  Buttons: "Allow and continue" / "Not now". Not now leaves the coach unusable but the rest of the app works (no blocking of other features).
- Persist consent server-side: additive column `coach_settings.ai_consent_at timestamptz` (or profiles), set via RPC. Edge function coach-chat must refuse (403 `{error:"consent_required"}`) when null. Backward compatible: main's client does not send consent, so for main gate only... NOTE: since edge-function changes go live for main immediately, do the server check as: reject only if `ai_consent_at is null AND the request has header x-fathom-consent-aware: 1` OR add the server check later after main ships. Simplest backward-compatible path: client-side gate now + server column; server enforcement deferred (note it in the issue).
- Add a way to withdraw: Coach reminders/settings page row "AI coach: On/Off" that clears ai_consent_at (and offers to clear chat + memories, reusing clearChat).
- Coach push reminders (coach-push) do not call the LLM, so they are unaffected.

## Acceptance criteria
- Fresh account: opening /coach shows the consent card; no network call to coach-chat happens until "Allow" is tapped (verify in devtools/edge logs).
- Starter chips and /coach?fill=today also respect the gate.
- After Allow, the coach works as before; consent survives reload and a second device (server-side).
- A visible toggle lets the user withdraw; after withdrawing, the card shows again.
- Demo account appreview@fathom.app is pre-consented (set the column via SQL) so screenshots/review flow still show history, OR the review notes mention the one-tap consent. Tell compliance_lead which.
- Privacy policy names Groq and what is sent (handled in the privacy-policy issue; link them).
- No exclamation points, no emojis. tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed from audit against live guidelines (5.1.2(i)).
