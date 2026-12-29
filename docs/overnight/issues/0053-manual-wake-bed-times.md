status: review
type: feature
severity: P1
owner-role: builder
files: app/(app)/profile/page.tsx, app/(app)/page.tsx (ScheduleNote), supabase/migrations/<new>_schedule_manual_fallback.sql

## Problem
The daily plan, pace marker, "Day's wrapped up" and the 4 checkpoints all assume 7 AM – 11 PM unless the user owns WHOOP or an Apple Watch. A 5 AM gym-goer or a night-shift nurse is "behind" all morning or "done" early, and the only fix offered is "Connect a wearable to tailor it". tracker_settings already has `wake_time`/`sleep_time` (saveSettings supports them, coach reminders read them) but there is no UI and `get_my_schedule()` (migration 20270115000000) ignores them, falling back to constants 420/1380.

## Spec
1. DB (additive, compatible with main): new migration re-creating `get_my_schedule()` (keep security definer + search_path per 20270121000000) so the no-wearable branch and the wearable fallbacks use `tracker_settings.wake_time/sleep_time` for the caller instead of 420/1380. Return extra key `'manual', true` when no wearable. Users who never set times have 07:00/23:00 stored or null -> coalesce to the same 420/1380, so main behaves identically.
   bed_minute mapping: sleep_time before 16:00 means after midnight -> add 1440 (column contract 960..2160).
2. Profile > Goal & schedule sheet: add two time fields under the goal:
   - `Usually up at` (default 7:00 AM), `Usually in bed by` (default 11:00 PM), native `<input type="time">` styled like Field.
   - Replace the paragraph with: no wearable -> `Your plan runs from {wake} to an hour before {bed}, front-loaded earlier in the day.` ; wearable -> `{Provider} sets these from your sleep. These times are used when it has no data.`
   - Validation: awake window between 8 and 20 hours, else inline `That's a {n}-hour day. Pick times at least 8 hours apart.`; Save writes daily_goal_oz + wake_time + sleep_time in one saveSettings call.
3. Home ScheduleNote (no wearable): `Your {wake} – {bed} plan · Edit` where Edit opens /profile?sheet=goal (add query handling to open the sheet), plus keep a secondary link `Connect a wearable` -> /health.
4. Onboarding untouched (no new step; fewer taps).

## Acceptance criteria
- Throwaway: set 5:00 AM / 9:00 PM -> Home checkpoints move earlier; marker reflects new window; at 9:30 PM pace says the day is done.
- Demo/main users with no saved times: identical schedule JSON values as before (compare `select get_my_schedule()` before/after while impersonating via set_config of request.jwt.claims on a throwaway).
- Wearable users keep wearable times.

## Notes log
- 2026-12-29 01:35 design_scout: filed.
- 2026-12-29 01:15 builder: migration 20270208002100_schedule_manual_fallback.sql applied (body copied from live): get_my_schedule uses tracker_settings wake/sleep (bed before 16:00 gets +1440), adds 'manual': true. Impersonated before/after: demo/sam/qa identical except manual key; Jack (WHOOP) unchanged; all 16 tracker_settings rows are 07:00/23:00 defaults, so main is unaffected. Profile goal sheet: 'Usually up at' / 'Usually in bed by' time fields, 8-20 h validation, one saveSettings for goal+wake+sleep, wearable vs manual copy; /profile?sheet=goal deep link. Home ScheduleNote: 'Your {wake} – {bed} plan · Edit · Connect a wearable'. On qa with 5 AM-9 PM, checkpoints are 8:45 AM/12:30/4:15/8 PM and 9:30 PM is after-window. Shots: /tmp/overnight/builder/shots/s53_sheet_profile_sheet_goal.png, s53_sheet_err_profile_sheet_goal.png, s53_home2pm_.png, s53_home930_.png
