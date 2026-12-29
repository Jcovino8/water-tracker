status: done
type: feature
severity: P2
owner-role: builder
files: ios/App/App/AppDelegate.swift, lib/native.ts, app/(app)/quick/page.tsx (or a new app/(app)/snooze/page.tsx), lib/coach.ts

## Problem
A reminder push has two actions, "Log my bottle" and "Log 8 oz" (0041). When the user can't drink right then (in a meeting, driving, at the gym before the bottle is refilled), the only choices are to ignore it or log something false. Ignored reminders teach users to tune out every reminder, and false logs break "real data". WaterMinder and Apple's Reminders/Calendar notifications offer a one-tap snooze. Fathom already has the backend for it: coach_reminders_once and add_coach_reminder (0051) fire a one-off push at a given time.

## Spec
1. AppDelegate: add a third action to the FATHOM_LOG category:
   `UNNotificationAction(identifier: "SNOOZE_1H", title: "Remind me in an hour", options: [.foreground])`
   Order: Log my bottle, Log 8 oz, Remind me in an hour.
2. lib/native.ts pushNotificationActionPerformed: `SNOOZE_1H` → `/snooze`.
3. New page app/(app)/snooze/page.tsx, styled like /quick (lake background, centered, no tab chrome needed):
   - On mount, call `add_coach_reminder(p_fire_at = now + 60 min rounded up to the next 5 min, p_note = null)` once. Guard against a double call under StrictMode with a ref.
   - Working: the same spinner as /quick, caps line `Setting a reminder`.
   - Done: Moji `hourglass` at 96, headline (num, 30px, uppercase) `Reminder set`, body `I'll nudge you at {h:mm A}.` The button `Back to Today` links to `/`. Auto-redirect to `/` after 2.5 s, as /quick does after logging.
   - Quiet hours: if the fire time falls inside the user's quiet hours or after their window end, don't set it. Show headline `Quiet hours`, body `You're done for tonight. Reminders pick up tomorrow.` with no redirect delay change.
   - Error (offline or RPC fail): headline `Couldn't set it`, body `Check your connection and try again.`, plus a `Try again` button. No outbox. A late reminder is worse than none.
4. The one-off push sent at fire time uses the existing 'once' path and its existing copy. Don't add a new kind.
5. Cap: if the user already has a pending once-reminder within the next 70 min, reuse it (return its time) instead of stacking another. That check can live client-side by reading coach_reminders_once (the select policy already allows it).
6. No exclamation points, no emojis, and no oz amount in the copy (compliance 0123).

## Acceptance criteria
- On the simulator or a device, long-pressing a reminder shows three actions. Tapping "Remind me in an hour" opens /snooze, shows "Reminder set · I'll nudge you at 4:05 PM.", and a coach_reminders_once row exists for that time. Delete it after the test on a qa account.
- Snoozing twice within a few minutes leaves one pending row.
- During quiet hours it shows the Quiet hours state and no row is written.
- Web check: /snooze works at 430x932 in all three states. Shots: s147done, s147quiet, s147err.
- The reminder settings page (/coach/reminders) already lists one-off reminders (0051). The snoozed one shows there and can be deleted.

## Notes log
- 2026-12-29 03:05 design_scout: filed (smarter reminders, frictionless; reuses 0051, no new service).
- 2026-12-29 03:10 design_scout: renamed from 0147 to 0147a (collision with bug_hunter 0147). Builder commit 3806e9b refers to "0147", so read that as 0147a. Review shots (s147done/quiet/err) pass, design accepts. The 4:05 AM time in s147done comes from a qa account with no quiet hours, which is fine for the test.
- 2026-12-29 03:35 EST verifier: DONE for web; the notification long-press needs a device and is added to Needs Jack. v0147a.mjs with builder's preSnz.js. 'set' on qa6 at 03:34: 'Reminder set · I'll nudge you at 4:35 AM.', back to / after 2.5 s. A second snooze right after shows the same time, and SQL has exactly 1 coach_reminders_once row (fire_at 09:35Z, unsent). /coach/reminders lists 'Today · 4:35 AM' under Scheduled, and the X (aria 'Remove reminder for Today at 4:35 AM') removes it (0 rows after). 'quiet' on qa1 (real 21:30-08:00): 'Quiet hours · You're done for tonight. Reminders pick up tomorrow.' with no row written. 'err': 'Couldn't set it · Check your connection and try again.' plus Try again, staying on /snooze. The only console noise is Chrome's navigator.vibrate blocked before a user gesture (from haptic on page open; harmless).
