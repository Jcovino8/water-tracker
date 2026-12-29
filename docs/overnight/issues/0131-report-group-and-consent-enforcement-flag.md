status: open
type: compliance
severity: P2
owner-role: patcher
files: app/(app)/groups/[id]/page.tsx, components/report-sheet.tsx (or wherever ReportSheet lives), supabase/functions/coach-chat/index.ts

## Problem
1. Guideline 1.2: a group's name, description and photo are user-generated content seen by every member, but they can't be reported. People, messages and coach replies can (0034). The profanity filter (social_groups_filter) catches words but not images or harassment by context.
2. Guideline 5.1.2(i) (0014 follow-up): the "Coach uses AI" consent card is enforced only on the client. coach-chat still sends data to Groq when coach_settings.ai_consent_at is null. Server enforcement was deferred because production (main) doesn't have the consent card yet, so enforcing now would break the coach on main.

## Proposed fix
1. Add "Report group" to the group header menu (next to Leave). Open the existing ReportSheet with kind "other" (or a new "group" kind if the reports check constraint allows it, additive only) and context {group_id, name}, with reasons like the user report: "Inappropriate name or photo", "Harassment", "Spam", "Something else". The moderator push and the Moderation screen should show the group name, and the existing "remove group photo" action should work from it. Hide the item for the group owner reporting their own group.
2. In coach-chat, read app_secrets key `enforce_ai_consent` (default false when missing). When it's true and the caller's coach_settings.ai_consent_at is null, return 403 `{ error: "consent_required" }` before any LLM call, memory write or summary. The client shows the consent card on that error, and a reply with no consent shows nothing. Don't set the flag to true tonight. Add a Needs Jack line to docs/overnight/STATUS.md: "After overnight merges to main and the web deploy is live, set app_secrets enforce_ai_consent = true (0131)."

## Acceptance criteria
- On a qa account in a group it doesn't own, the menu shows Report group. Submitting creates a reports row with the group id in context, and the moderator gets the usual push. The owner doesn't see the item.
- With enforce_ai_consent missing or false, coach behavior is unchanged. In a rolled-back or qa test with it true and ai_consent_at null, coach-chat returns 403 consent_required and no request reaches Groq (check trace or logs; don't spend Groq quota, see 0117). With consent set, it works.
- No exclamation points. Typecheck and lint pass. coach-chat is redeployed.

## Notes log
- 2026-12-29 02:26 compliance_lead: filed for patcher (queue empty). Combines the 0034 optional Report group item and the 0014 server-side consent follow-up, behind a flag so main is not broken.
