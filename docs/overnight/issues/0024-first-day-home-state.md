status: done
type: design
severity: P1
owner-role: builder
files: app/(app)/page.tsx, components/fill-in-card.tsx

## Problem
Fresh account created 11:52 PM (qa-design_scout-1) lands on Home and sees, on day one:
- FillInCard: "Nothing logged today. Forgot to track?" (they just signed up; nothing to forget).
- Pace tile: "−100 oz / Day's wrapped up" (scolding number before the first sip).
- This week: 6 empty pre-signup bars plus today.
- Today's plan: "100 oz short of today's goal."
The first screen after signup should feel like a start line, not a deficit.

## Spec
Define `isFirstDay = !overview.first_day || overview.first_day === overview.today` and `noLogsEver = !overview.first_day && entries.length === 0`.
1. FillInCard: do not render for `today` when `firstDay` is null or equals today (pass `firstDay`, already a prop; add the check for the today branch).
2. When `noLogsEver`:
   - Pace tile: value `Day 1`, sub `Log your first drink` , mini-dial empty, Moji `sunrise`.
   - Replace the "Today's plan" card body with: title `Your first day`, body `Tap your bottle or the +{quickOz} oz button. Your plan and pace start with your first drink.` (keep checkpoints row hidden).
   - "This week" chart: render only days `>= first_day` (or today only); empty days are not drawn. Caption under chart: `Day 1 of your first week`.
3. Late signup (now past `bed_minute - 120` local, and noLogsEver): add line under the dial legend: `Late start. Log what you can tonight; tomorrow is your first full day.` and suppress the negative pace number entirely.
4. After the first log on day 1, Pace tile shows normal values, but never the "after-window" negative copy; use `Day 1 · {fmtOz(todayOz)} oz in`.

## Acceptance criteria
- New throwaway account signed up any time: no "Forgot to track?" card, no negative oz on Home before first log.
- Week chart shows no pre-signup bars.
- Existing accounts (demo) unchanged.
- Screenshots of new account at 2 PM-like and 11 PM states (mock `now` via TZ if needed) in notes.

## Notes log
- 2026-12-28 23:59 design_scout: filed after fresh-account walkthrough.
- 2026-12-29 00:50 builder: done. FillInCard skips 'today' on the signup day; no-logs-ever Pace tile = Day 1 / Log your first drink (sunrise, empty dial); Today's plan = 'Your first day' copy, checkpoints hidden; This week draws only days >= first_day with fixed-width bars + 'Day N of your first week' caption (first 7 days); late start line when within 2 h of bed; day-1 after-window tile = 'Day 1 · N oz in'. Demo unchanged. Shots: /tmp/overnight/builder/shots/s24_2pm_.png, s24_2pm_low_.png, s24_11pm_.png, s24_11pm_after_.png, s24_demo_.png
- 2026-12-29 01:15 verifier: DONE (2x, fresh qa-verifier-6, about 1 AM local). Home has no 'Forgot to track?' card and no negative oz. Pace tile shows 'Day 1 / Log your first drink'. This week shows 'Day 1 of your first week'. Streak 0 shows no risk banner (0023). Demo Home is unchanged (demo1/demo2). P3 follow-up, not blocking: on day 1, /trends 1 WEEK still draws 7 empty baseline slots Wed-Tue, and the insight reads 'You logged on 0 of 7 days. Days with no logs drag your average down the most.' That counts pre-signup days. Suggest the same first_day clamp there.
