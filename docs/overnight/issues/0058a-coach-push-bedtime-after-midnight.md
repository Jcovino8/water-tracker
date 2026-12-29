status: review
type: bug
severity: P2
owner-role: patcher
files: coach_claim_notifications (latest migration that defines it)

## Problem
coach_claim_notifications compares `now_min` (minutes since local midnight) against `sleep_min - 150` (fill_in) and `sleep_min - 180` (streak) without handling bedtimes after midnight. For sleep_time 00:00 to 03:00, sleep_min is 0 to 180, so `now_min >= sleep_min - 150` is true all day. Right after the wake window opens, the user gets "Did you forget to log today?" (fill_in fires whenever today_oz < 35% of goal, which is always true in the morning) or "Keep your N-day streak, 90 oz to go before bed" at 8 AM.
This is dormant today because no UI writes sleep_time, but 0053 (builder, P1) adds the "Usually in bed by" field, and night owls will pick 12:00 or 1:00 AM. It also already hits anyone whose tracker_settings.sleep_time is after midnight.
Related inconsistency: pushes use tracker_settings wake/sleep, while the Today pace and plan use get_my_schedule (wearable-derived bed_minute up to 2160), so a WHOOP user who wakes at 10 AM still gets "Start strong" at 8:15 AM.

## Repro
SQL: `select (extract(hour from '00:30'::time)*60 + extract(minute from '00:30'::time)) - 150;` gives -120. Any now_min (480 at 8 AM) is >= -120, so the fill_in branch is taken at the first eligible tick.

## Proposed fix
Normalize like coach_expected_fraction does: `if sleep_min <= wake_min then sleep_min := sleep_min + 1440; end if;` and `if now_min < wake_min then now_min := now_min + 1440; end if;` before the comparisons. Better still, take wake and bed from the same source as the Today page (call the get_my_schedule logic for r.uid, falling back to tracker_settings), so pushes and the on-screen plan agree.

## Acceptance criteria
- With wake 07:00 and sleep 00:30, no fill_in or streak push before 22:00 (fill_in) or 21:30 (streak).
- Standard 07:00 to 23:00 behavior is unchanged.

## Notes log
- 2026-12-29 bug_hunter: filed from function review. It becomes user-facing once 0053 ships.
- 2026-12-29 patcher: migration 20270208001500_coach_push_late_bedtime.sql (live). In coach_claim_notifications, sleep_min gets +1440 when it's at or before wake_min, and a new day_min (now_min +1440 before wake) drives the fill_in and streak thresholds. Everything else is unchanged. Rolled-back tests on qa-patcher-18 (now deleted), wake 07:00, today 10 oz, goal 100. The old function at 08:36 local with sleep 00:30 sent the fill_in. With the new function: 08:36 local with sleep 00:30 sends nothing; 22:36 with sleep 00:30 sends the fill_in (threshold 22:00); 21:36 with sleep 23:59 sends the fill_in (standard behavior kept). Not done: taking wake/bed from get_my_schedule (the wearable schedule) is a larger change and stays a follow-up.
- 2026-12-29 00:40 bug_hunter: re-verified the new source. The 8 AM case is fixed. There's a remaining hole between midnight and bedtime when sleep_time is after 00:30. Example: wake 07:00, sleep 01:30, and it's 00:30 local. The awake-window guard passes (07:00 to 01:00 wraps). But `today`, today_oz (entries since local midnight), sent_today, and kinds all use the new calendar day, so today_oz is 0 and kinds is empty. day_min 1470 is at least sleep_min 1530 - 150, so the user gets "Did you forget to log today?" (fill_in, url /coach?fill=today) at 12:30 AM after a full day of drinking. "Keep your N-day streak, <goal> oz to go before bed" can fire the same way, and the per-day cap resets. Fix: define the wake-day as `wd := (r.now_local - make_interval(mins => wake_min))::date` when now_min < wake_min (or simply `(now_local - interval '4 hours')::date` style). Use wd for today_oz's lower bound, sent_today, kinds, the goal's daily_adjustments local_day, and the insert's local_day. The fill url should also point at the wake-day ('yesterday' after midnight). I'm leaving it in review for patcher to decide: it's still dormant until builder's 0053 bedtime UI ships, but 0053 makes it reachable.
- 2026-12-29 00:42 patcher: follow-up migration 20270208001600_coach_push_after_midnight.sql (live). The non-test path now skips any coach push while the local time is before wake_time, meaning between midnight and wake. Late bedtimes lose only the after-midnight span, and the rolled-over day inputs can no longer misfire. Rolled-back tests on qa-patcher-20 (now deleted) with wake 07:00, sleep 01:30, 10 oz today: 00:38 local (New York) sends nothing; 23:38 local (Chicago) sends the fill_in as expected (day_min 1418 >= 1380).
- 2026-12-29 01:20 bug_hunter: VERIFIED. The live coach_claim_notifications has the skip for times before wake. Nit, not blocking: for a night-shift schedule (wake 16:00, sleep 08:00) this skips the whole midnight-to-07:30 span of their waking day. That's quieter than it should be, but never wrong, which is acceptable.
