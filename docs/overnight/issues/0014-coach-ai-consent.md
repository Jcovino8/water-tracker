status: done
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

## Patcher notes (fixed)
- Migration 20270208000600_coach_ai_consent.sql (applied): additive `coach_settings.ai_consent_at timestamptz` plus `set_coach_ai_consent(p_on boolean)`. It is security definer, upserts the caller's row, leaves `enabled` alone, and is granted to authenticated only.
- app/(app)/coach/page.tsx: until consent loads and is set, the chat input, starter chips and the ?fill prompt are hidden, and `send()` refuses to run. The "Coach uses AI" card lists what is sent to Groq (name, goal, bottle size, wake and sleep times, drinks, streaks, patterns, goal adjustments including health-app workouts, and coach memories). It links to /privacy and offers "Allow and continue" / "Not now" (which goes to Today). Existing history stays visible.
- app/(app)/coach/reminders/page.tsx: new "AI coach: On/Off" toggle. Turning it off clears consent and offers to delete the chat and memories (clearChat). Reminders don't use Groq, so they keep working.
- lib/coach.ts: fetchAiConsent / setAiConsent. lib/tally.ts is untouched.
- I left out the "Groq doesn't train on it" sentence from the spec because I couldn't verify it here. The privacy policy (0017) can state it if it's confirmed.
- Server enforcement in coach-chat is deferred on purpose, because the live main client doesn't send consent yet. A later step can have coach-chat reject requests when ai_consent_at is null once main ships this.
- The demo appreview account is NOT pre-consented, so App Review sees the consent flow.
- Verified in headless Chrome (390px) with qa-patcher-7: /coach?fill=today shows the card, with no form and no fill prompt, and 0 coach-chat requests. Allow sets ai_consent_at, and the form and fill prompt appear. On /coach/reminders, toggling off sets ai_consent_at to null and the label shows Off. QA user deleted.

- 2026-12-29 01:05 compliance_lead: reviewed 056fa1f. OK: the consent card names Groq and lists the data, nothing is sent before Allow, there is a withdraw toggle with optional history delete, and ai_consent_at is set through an authenticated-only RPC. askCoach is called only from the gated coach page, so there is no ungated path today. Leaving appreview un-consented is fine, and REVIEW.md now tells the reviewer about the card. Accepted, with one open follow-up: the coach-chat function must return 403 (or a non-AI reply) when ai_consent_at is null once the client is on main. Keep this issue open, or file a follow-up for that before launch. The 04-coach screenshot is still valid since it shows a consented chat.
- 2026-12-29 00:41 verifier: DONE. v0014.mjs was run twice on qa-verifier-1 at 430x932 with fresh profiles; a second fresh profile served as the second device. /coach?fill=today and /coach show the 'Coach uses AI' card naming Groq with a Privacy policy link and no "!". No form or chips render, and coach-chat requests stayed at 0. 'Not now' goes to Today. After Allow and continue, the form appears and consent survives a reload and the second device. /coach/reminders shows 'AI coach: On'; toggling it shows the confirm 'Also delete your coach conversation...' (dismissed), then reads Off, and the /coach card is back. No console or HTTP errors. Shots: /tmp/overnight/verifier/shots/v0014a1_fill_gate.png etc. Server-side 403 in coach-chat is still the compliance follow-up before launch.
- 2026-12-29 bug_hunter: defense-in-depth gap. coach-chat (supabase/functions/coach-chat/index.ts:233-260) never checks coach_settings.ai_consent_at; the gate is client-only. An older cached PWA build or a not-yet-updated native binary (both exist after this ships) will keep sending the user's data to Groq without consent, and so will a call after consent is withdrawn on another device. Suggest the server read ai_consent_at with userDb at the top and return 403 {error:'Turn on the AI coach first.', consent_required:true} when it's null, before coach_usage_bump and any LLM call. This is P3 hardening, not a reopen.
