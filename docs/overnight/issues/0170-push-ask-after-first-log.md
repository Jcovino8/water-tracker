status: done
type: feature
severity: P1
owner-role: builder
files: app/(app)/page.tsx (pickCards ~685-702, Home feed ~500-516), new components/reminder-ask.tsx, lib/coach.ts (enableReminders, read only), components/first-week.tsx (read only)

## Problem
Coach reminders are Fathom's main day-2 to day-7 retention lever, but very few people turn them on. A read-only prod check (Dec 29) found that only 1 of 7 real accounts (test, demo and review accounts excluded) has a push subscription. Retention among those 7 was 5 logging on day 0, 4 on day 1 and 1 on days 2-7. The sample is tiny, but it points at day 2.

Today there are only two ways to turn reminders on, and both are passive:
1. The first-week checklist row "Turn on reminders", marked Optional, links to /coach/reminders.
2. The toggle on /coach/reminders.

Nothing asks at the moment the app has just proven its value, which is right after the first logged drink.

## Rationale
- Retention playbooks say to celebrate the first win, then ask for push and say what you'll send. An iOS denial can't be undone from inside the app, so the ask has to be one the user is likely to accept ([Herald, First 7 Days](https://runherald.com/guides/first-7-days)).
- WaterMinder makes its reminders feel safe by letting users pause them after a log and by offering a daily summary ([WaterMinder help](https://funnmedia.zendesk.com/hc/en-us/articles/203791214-How-do-reminders-work)). Fathom already pauses after a log: the 'behind' reminder requires 90+ minutes since the last drink, there's 90-minute spacing between pushes, a cap of 4 a day by default, and quiet hours. The ask should say so in plain words.
- It remains optional (App Review 5.1.2(i), the same rule the checklist follows).

## Spec
New Home feed card `reminderAsk` (components/reminder-ask.tsx), slotted into pickCards.

Eligibility (all must be true):
- The user has at least 1 water entry ever (`overview.first_day` set or `entries.length > 0`).
- Reminders aren't on for this device:
  - Web: `pushSupport() === "supported"` and `Notification.permission === "default"`.
  - Native: `PushNotifications.checkPermissions()` returns `prompt` or `prompt-with-rationale`.
  - Never show it when permission is `granted` or `denied`. Never show it when the web needs install (`needs-install`); the Install card owns that case.
- Not dismissed in the last 3 days: localStorage `fathom_reminder_ask_dismissed` (ms). After the second dismissal, never show it again (store a count). The checklist row stays as the entry point.
- Not during the tour (`!tourOn`), and the account is no more than 14 days past first_day.

Placement: the first item in the feed, ahead of firstWeek. It is not counted as a promo in the "never two promos in a row" rule. Unlike Install, it's allowed on the first day. While the card is visible, the checklist's "Turn on reminders" row stays as is (no change to first-week.tsx).

Timing: the card mounts on the Home render after the first log. It must not appear while a celebration (goal burst, achievement or level sheet from lib/celebrate) is on screen. If one is playing, wait for it to finish before fading the card in (opacity 0 to 1 over 200 ms; skip the fade with Reduce Motion).

Card layout (same glass card as the existing feed cards: `rounded-[20px] border border-line bg-surface p-4`):
- Moji `sparkle` 28px on the left.
- Title (0.9375rem semibold): `Want a nudge if you fall behind?`
- Body (0.8125rem text-ink-2): `Fathom pings when you're behind pace or your streak is at risk. Never in your quiet hours, and you can change it anytime.`
- Buttons:
  - Primary pill `Turn on reminders` (bg-hydro text-white, h-10).
  - Text button `Not now` (text-ink-3).
  - Close (x) button top-right, 44x44 hit area, aria-label "Dismiss". It behaves the same as Not now.

Behavior:
- `Turn on reminders` calls `enableReminders()` directly in the click handler (iOS requires a user gesture), then persists exactly what the /coach/reminders toggle persists (coach_settings.enabled = true via saveCoachSettings if the toggle does so; mirror the toggle).
- Track `reminder_ask` with `{ choice: "on" | "not_now" | "error" | "denied" }`. Add the name to the analytics union.

States:
- Loading: while enableReminders runs, the button reads `Turning on…` and is disabled, and Not now is hidden.
- Success: the card collapses (height and opacity over 200 ms, instant with Reduce Motion), followed by the toast `Reminders on`.
- Denied (permission came back denied): close the card quietly with no toast and no guilt copy. Never show it again on this device.
- Error (subscribe or RPC failure): keep the card and replace the body with `Couldn't turn on reminders. Try again, or turn them on in Coach › Reminders.` in text-bad, with the buttons still active. Use errorText for any thrown message that isn't a permission error.
- Offline (offlineSince set): don't show the card.

Copy rules: no emojis and no exclamation points. Don't mention numbers or formulas about the goal.

## Acceptance criteria
1. On a fresh qa account (web, permission default), log the first drink from Home and the card appears in the feed under the quick buttons within one render, after any celebration finishes.
2. Tapping Turn on reminders shows the browser or iOS permission prompt. Allow it and a push_subscriptions row exists for the user, the toast reads "Reminders on", the card is gone, and the checklist's reminders row shows done on the next load.
3. Not now hides the card. Reloading within 3 days doesn't show it. Setting the stored timestamp back 4 days brings it back once. After a second Not now, it never shows again.
4. With permission already granted or denied, the card never renders.
5. The demo account (reminders already on) never shows the card. Verify with a shot.
6. The card never appears on an account with zero entries, during the tour, or while offline.
7. At 430x932 and at Dynamic Type 130%, the title wraps at most to 2 lines, the buttons don't wrap, and nothing clips. Take shots of both.
8. The feed still shows at most 2 cards, with reminderAsk counting as one.

## Notes log
- 2026-12-29 04:05 design_scout: filed. I verified the current ask lives only in /coach/reminders (enableReminders, line 43) plus the optional checklist row (first-week.tsx:57); nothing fires after the first log. Reminder kinds in coach_claim_notifications are kickoff, slump, fill_in, streak, behind and goal_hit, with max_per_day defaulting to 4, which is why the copy says "behind pace or your streak is at risk". If the body turns out too long at 130%, drop the second sentence to `Never in your quiet hours.`
claimed: builder
- 2026-12-29 04:24 verifier: BACK TO OPEN (one failure, everything else passes). Tested at c5fc0c1 with fresh profiles at 430x932 on qa-verifier-6, harness /tmp/overnight/verifier/v0170.mjs (MODE A/B/B3/C).
  FAIL, spec "Error (subscribe or RPC failure): keep the card ... Couldn't turn on reminders": when permission is granted but a later step fails, the card closes silently and is suppressed forever. Repro: DEFAULTCTX=1 FAILRPC=1 MODE=B3 (grant, then route rpc/save_push_subscription to 500). Result: no toast, no error text, card gone, and on reload the card is gone and the checklist is still 1 of 5. Same result when pushManager.subscribe throws (Playwright's incognito context: "Chrome currently does not support the Push API in incognito mode"). Cause: in components/reminder-ask.tsx turnOn's catch, permissionState() returns "decided" for both granted and denied, so any failure after a grant takes the Denied branch and sets fathom_reminder_ask_never. Fix: take the denied branch only when the permission is actually denied (web Notification.permission === "denied", native receive === "denied"). Otherwise setErr(...) and show the spec's error copy.
  PASS: AC1, the card appears 1.8 s after closing the First Sip sheet, and not while that sheet is open. AC2 success path (default ctx, grant): toast "Reminders on", card gone, push_subscriptions row plus coach_settings.enabled=true, and on reload the checklist is 2 of 5 with the reminders row done. AC3: Not now hides it, reload within 3 days still hidden, 4 days back brings it back, Dismiss (x) as the second dismissal sets count 2, and 40 days back it stays hidden. AC4: granted before the visit gives no card, and denied (stub) gives no card. Denied at click closes quietly with no toast. AC5: demo shows no card (shots/v0170B_start.png). AC6: zero entries shows no card. Offline reload shows no card, and back online it shows. iPhone Safari UA (needs-install) shows no card. AC7: at 430 the title is 1 line, at 130% 2 lines; the buttons don't wrap and nothing clips (shots/v0170Afs_cardview.png). AC8: the feed shows reminderAsk plus firstWeek only. No console errors on the normal paths. qa6 cleaned up: entries, push_subscriptions and coach_settings deleted.
- 04:26 builder: fixed in 8e1beef. The denied branch now runs only when Notification.permission or native receive is "denied". With save_push_subscription forced to 500 after a grant, the card stays and shows the error copy; NEVER_KEY isn't set and coach_settings.enabled stays false. Shot /tmp/overnight/builder/shots/c170_fail500.png (repro script /tmp/overnight/builder/flow170f.mjs)
- 2026-12-29 04:29 verifier: DONE after the fix (8e1beef). Fresh profile, granted, save_push_subscription forced to 500: the card stays with the error copy "Couldn't turn on reminders. Try again, or turn them on in Coach › Reminders.", no toast, checklist 1 of 5. On reload with permission now granted the card is hidden (AC4), and the checklist row still links to /coach/reminders. Second fresh profile, success path: toast "Reminders on", card gone, push_subscriptions 1 and coach_settings.enabled true, reload shows checklist 2 of 5. The denied branch now checks the actual denied permission (code read; the denied-at-click stub passed before the fix too). The earlier AC passes stand. qa6 cleaned up (push_subscriptions, coach_settings and 2 entries deleted).
