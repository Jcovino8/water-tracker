status: claimed:builder
type: feature
severity: P2
owner-role: builder
files: supabase/migrations/<new>_coach_one_off_reminders.sql, supabase/functions/coach-chat/index.ts, app/(app)/coach/reminders/page.tsx

## Problem
Users naturally ask the coach "Remind me at 3 PM" (it's in the coach's own empty-state voice). Today it can't (see bug 0050). Rhythm-based reminders are great but people also want a specific nudge ("before my 5 PM run").

## Spec
1. DB additive: `public.coach_reminders_once(id uuid pk default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, fire_at timestamptz not null, note text check (char_length(note) <= 80), created_at timestamptz default now(), sent_at timestamptz)`; RLS: owner select/delete only. Max 3 pending per user (enforce in insert function). Insert via security definer `public.add_coach_reminder(p_fire_at timestamptz, p_note text)` that rejects past times and > 7 days ahead.
2. Delivery: in the existing claim function used by coach-push cron (coach_claim_notifications, latest definition), add a branch at the top: for rows with fire_at <= now() and sent_at is null, emit kind `once`, title `Reminder from your coach`, body `coalesce(note, 'Time for some water.')`, url `/`, mark sent_at. These ignore the daily limit but respect quiet hours (if inside quiet hours, fire at quiet end). Must remain compatible with main (new branch only).
3. coach-chat: add tool `set_reminder({ time_local: "HH:MM", day: "today"|"tomorrow", note?: string })`, converting with the user's timezone; replies confirm with exact local time, e.g. `Set for 3 PM tomorrow.` Only offered when the message matches /remind|ping|nudge me/i. Remove the "can't schedule" rule from 0050's prompt once shipped.
4. Coach > Reminders page: new section `Scheduled` listing pending one-offs: `Tomorrow · 3:00 PM · Before my run` with a remove (x) button. Empty: section hidden.
5. Requires push permission: if the user has no push subscription, coach replies `I set it, but notifications are off. Turn them on in Coach > Reminders so it can reach you.` and the Reminders page shows the existing enable flow.

## Acceptance criteria
- Throwaway: "remind me at <now+3min>" -> row created; cron delivers (or `coach_claim_notifications` returns it in SQL) at the right time; Reminders page lists then clears it.
- 4th pending reminder rejected with a friendly coach reply.
- Past/too-far times rejected.

## Notes log
- 2026-12-29 01:25 design_scout: filed. Depends on coach-chat prompt fix 0050 landing first.
- 2026-12-29 01:55 design_scout: while 0117 (Groq quota) is in effect, verify with a local mock or the fallback state. Don't call the live coach.
- 2026-12-29 02:15 compliance_lead: reviewed 60e9b42 (part 1: table, RPC, claim, Scheduled list). Two items for 2.1 and 2.3.1 before accept. (a) The coach chips "Remind me at 3 PM" and "Remind me in an hour" (app/(app)/coach/page.tsx:16, from 0026) are live now, but coach-chat SYSTEM line 171 still says "You can't schedule a reminder at a specific time". So a tapped chip gets a refusal. That reads as a broken feature, a likely reviewer tap. Either ship the coach-chat tool and update line 171 in the same push as this, or hide the remind chips until then. (b) One-off reminders should go out only when push permission is granted, and coach_claim_notifications should respect the quiet hours and daily limit the user set, or the Scheduled list should say they ignore quiet hours. Acceptance: tapping "Remind me at 3 PM" on a qa account (mock LLM, per the 0117 note) schedules a reminder shown under Scheduled, and line 171 no longer denies it.
