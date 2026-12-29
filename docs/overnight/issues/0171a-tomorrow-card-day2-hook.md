status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/page.tsx (pickCards ~685-702, plan/checkpoints ~344-353, feed ~500-516), new components/tomorrow-card.tsx

## Problem
On day 1 nothing gives a new user a reason to open Fathom on day 2. Once the goal is hit, or the evening winds down, Home says "Goal hit today" or "Day's wrapped up" and stops. A read-only prod check (Dec 29, 7 real accounts) found 4 users came back on day 1 but only 1 on days 2-7. Retention playbooks recommend a "day-2 hook" planted on day 1: tell the user what happens tomorrow, at the moment they finish today ([Enable3](https://enable3.io/blog/mobile-app-growth-strategy), [Herald](https://runherald.com/guides/first-7-days)).

## Spec
New Home feed card `tomorrow` (components/tomorrow-card.tsx).

Eligibility (all must be true):
- The account is in its first 7 days (`daysIn < 7` since `overview.first_day`, the same day count the Home code already uses).
- `todayOz >= goal`, OR now is within 120 minutes of sleep time (`s.state` is "after-window", or wake-day minutes >= sleep_min - 120, using the same wake-day clock as the reminder code so bedtimes past midnight work).
- Hidden after the first log of the next wake-day. It's naturally false then because the conditions reset.
- Not during the tour, and not offline.

Content: show times only, no oz. Tomorrow's goal adapts (workouts, sleep, heat), so a number shown tonight could be wrong tomorrow.
- Moji: `sun` if it exists in Tallymoji, otherwise `sparkle`, 28px.
- Title (0.9375rem semibold): `Tomorrow`.
- Line 1 (0.875rem text-ink-2): `Your day starts at {wake}. First checkpoint by {firstCpTime}.` Use clock12 for both. firstCpTime is `pace.plan.checkpoints[0].time`; the checkpoint times depend on wake and sleep, not on the goal.
- Line 2, only on the user's day 1 or day 2 and only if they have an NFC tag: `Tap your bottle when you wake up.` With no tag: `Log your first drink when you wake up.`
- If the goal wasn't met (the bedtime branch): the title stays `Tomorrow` and line 1 begins `Fresh start at {wake}.`, then `First checkpoint by {time}.` No shortfall amounts, per compliance.
- Display only; the card isn't tappable. No close button: it's gone by morning by itself.

Card priority: in the feed after `reminderAsk` (0170) and before `firstWeek`, still within the 2-card budget. The firstWeek checklist yields to it in the evening. That's intended: at that point the user needs a reason to return more than a checklist.

States:
- Checkpoint plan empty or not yet computed: hide the card (no skeleton).
- No wake time saved: use the existing default (7 AM), matching the "using 7 AM – 11 PM for now" copy.
- Reduce Motion: no fade-in. Otherwise opacity 0 to 1 over 200 ms.

Spoken label (aria-label on the card container): `Tomorrow. Your day starts at 7:00 AM. First checkpoint by 10:45 AM.`

## Acceptance criteria
1. On a fresh qa account, logging to the goal on day 1 makes the card appear in the feed with real wake and first-checkpoint times that match the Today's plan row.
2. On the same account with the goal not met, setting the clock (or the sleep time) so now is within 2 h of bedtime shows the "Fresh start at" variant with no oz numbers.
3. The demo account (more than 7 days old) never shows the card.
4. On the next wake-day the card is absent before the first log, and still absent after it.
5. The feed never shows more than 2 cards. With 0170 eligible too, both cards fit and firstWeek drops for that render.
6. At 430x932 and at Dynamic Type 130%, nothing clips. Take shots of both variants.
7. No emojis, no exclamation points, no goal formula, no oz amounts.

## Notes log
- 2026-12-29 04:10 design_scout: filed. I deliberately show times only (no "31 oz by 10:45") because tomorrow's adaptive goal isn't known tonight.
- 2026-12-29 04:15 design_scout: renumbered 0171 -> 0171a (collision with patcher's 0171; 0172 also taken).
claimed: builder
- 04:20 builder: built in f27c2be. Shots /tmp/overnight/builder/shots/t171a_goal100_crop.png, t171a_goal130_crop.png, t171a_eve130_.png, t171a_eve_.png
- 2026-12-29 04:35 verifier: DONE (f27c2be), fresh profiles at 430x932, harness v0171a.mjs. AC1: qa6 on day 1 logged 5x24 oz to its 100 goal. The card reads "Tomorrow / Your day starts at 7:00 AM. First checkpoint by 10:45 AM. / Log your first drink when you wake up." (no tag), the aria-label matches the spec, and 10:45 AM matches the plan row (35 oz 10:45 AM). AC5: the feed is Reminders (0170) plus Tomorrow, with firstWeek dropped. AC2: qa1 (day 4, goal not met) with the fake clock at 22:15 shows "Fresh start at 7:00 AM. First checkpoint by 10:45 AM." with no oz and no line 2, plus firstWeek. AC3: the demo at 22:15 shows no card (feed: Last week). AC4: qa6 with the fake clock at Dec 30 08:30 shows no card (feed: Reminders plus first week). I couldn't test after the next-day first log, because server clamp_future_water_entry_time moves a fake-future entry to now. AC6: at 430 and 130% (FS 20.8) no clip for either variant (shots/v0171agoalfs_card.png, v0171aevefs_card.png). AC7: no oz, emojis or !. A transient Home crash ("useRouter is not defined") came from someone's mid-edit of page.tsx (0181 in the working tree) and was gone on re-run.
