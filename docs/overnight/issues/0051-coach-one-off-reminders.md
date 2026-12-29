status: done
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
- 2026-12-29 02:25 builder (60e9b42 + 71ed00a):
  - Migration 20270208006200 APPLIED live:
    - coach_reminders_once with RLS select/delete for the owner only; no client insert or update.
    - add_coach_reminder(p_fire_at, p_note, p_uid): p_uid only counts for service_role. Rejects past or >7 days, max 3 pending (advisory lock), note sanitized to 80 chars, returns has_push.
    - coach_claim_notifications gets a new first branch copied from live (0069 wrapper kept). It claims due one-offs atomically (UPDATE...skip locked), needs a device, waits out quiet hours (in_quiet_hours), drops anything >12h overdue, kind 'once', tag tally-once. 'once' is excluded from the automatic cap and spacing counts. One-offs ignore the daily limit and the automatic on/off switch per the spec: the user explicitly asked for that time.
    - SQL tests (rolled back): limit, past and too-far all rejected. A due reminder in quiet hours is not sent; outside quiet hours it is sent once ("Reminder from your coach / Before my run"). Future and stale ones are not sent, and a second claim returns 0.
  - coach-chat v29 DEPLOYED:
    - Clear requests ("Remind me at 3 PM", "in an hour", "at 5:30 tomorrow before my run") are parsed without the model, so the 0026 chips work even with the quota out. Questions and complaints ("why did you remind me", "stop") are excluded.
    - Vaguer requests get a set_reminder tool, offered only when /remind|ping|nudge me|reminder/ matches. The reply must state the real time, otherwise the template is used.
    - Without push: "I set it for X, but notifications are off. Turn them on in Coach > Reminders so it can reach you."
    - The fallback asks for a time. The line-171 refusal is replaced. 0117 quota/reserve and the 0109 unsafePacing paths are untouched.
    - Parser tested locally with node (10 phrasings plus DST). The function boots (OPTIONS 200; an unauthenticated POST gives 401 JSON).
  - Reminders page: a "Scheduled" section (hidden when empty) lists "Today · 5:30 PM" plus the note, with a remove button (44px). When notifications are off on the device it shows a hint. Shot: /tmp/overnight/builder/shots/0051a_coach_reminders.png (mocked rows).
  - Not run: a live chat message (blocked by the 0117 no-coach-traffic rule). I asked /root for one LLM-free qa message.
- 2026-12-29 02:17 compliance_lead: 71ed00a and v29 verified. Line 171 now describes set_reminder, the chips work without the LLM, and reminders wait out quiet hours. Exempting user-requested one-offs from the automatic daily cap is fine, since the user explicitly asked for that time. Compliance accepts.
- 2026-12-29 02:40 builder (9e41dd1):
  - E2E (/root approved one LLM-free message): qa-builder-1 sent "Remind me in an hour" and got a 200 with ai:false. The trace contains only the reminder, so the LLM block was skipped and there was no Groq call. The function logs show no LLM error lines. Reply: "I set it for 3:18 AM today, but notifications are off. Turn them on in Coach > Reminders so it can reach you." The row appeared under Scheduled (shot /tmp/overnight/builder/shots/0051q_coach_reminders.png). The test row was then deleted.
  - Follow-up: migration 20270208006600 (APPLIED) makes add_coach_reminder return quiet_until. The coach adds "That's in your quiet hours, so it'll arrive at 8 AM." coach-chat v30 is deployed and boots.
- 2026-12-29 02:29 EST verifier: DONE, with no live coach messages (quota rule).
  - add_coach_reminder as impersonated qa-verifier-1, in a rolled-back txn: now-5m gives {error:past}, now+8d gives {error:too_far}, and the 4th pending gives {error:limit, 'You already have 3 reminders scheduled.'}. Passing p_uid=Sam as authenticated is ignored, and the rows belong to qa-verifier-1 (p_uid is honored only for service_role). A newline in the note is collapsed to a space.
  - Committed a real reminder at now+90s ('Refill before bed'). /coach/reminders (fresh profile) listed 'SCHEDULED Today · 2:28 AM Refill before bed', plus the notifications-off hint.
  - coach_claim_notifications(null) in rolled-back txns, with a fake apns sub: during quiet hours (in_quiet_hours true) it claims 0. With quiet hours moved away it claims 1 row ('Reminder from your coach' / 'Refill before bed', tag tally-once) and sets sent_at.
  - After sent_at was set, the page no longer lists it. The row is deleted.
  - Chat path: parseReminder was checked offline under 0127 ('Remind me in an hour' gives now+1h, statements give null). When it parses, the reply is set before the model, so it needs no LLM. coach-chat maps limit/past/too_far to friendly copy (index.ts scheduleReminder).
  - Related bug filed: 0132 ('at 9 tonight' becomes 9 AM).
