status: done
type: feature
severity: P1
owner-role: builder
files: app/(app)/page.tsx, components/first-week.tsx (new)

## Problem
Day-1 to day-7 has no guided path. The 9-step tour explains tabs but nothing tracks whether the user did the things that predict retention: first log, pairing the NFC tag (the core frictionless promise), turning on reminders, adding a friend, hitting the goal once. Duolingo/Strava-style "getting started" checklists convert intent into habit.

## Spec
New component `FirstWeek` rendered on Home below the quick-log buttons while `first_day` is null or within the last 7 days AND not all items done AND not dismissed.
Card title: `Your first week` ; right side `{done} of 5`. Thin progress bar (var(--hydro)).
Items (each row: Moji, label, chevron or check). Real data only:
1. `Log your first drink` – done when overview.first_day != null. Tap -> scrolls to quick-log (or quickLog primary).
2. `Pair your Fathom tag` – done when the user has a paired tag (same source pair-chip page uses) or any entry with source nfc. Tap -> /pair-chip.
3. `Turn on reminders` – done when coach reminders/push are enabled (same flag coach/reminders reads). Tap -> /coach/reminders.
4. `Add a friend` – done when friends count > 0. Tap -> /social.
5. `Hit your goal once` – done when overview.goal_days > 0.
When all 5 done: card shows `First week, done` + Moji `party` once, then hides forever (localStorage `fathom_firstweek_done`).
Dismiss: overflow X -> confirm-less hide, `fathom_firstweek_hidden`.
Loading: render nothing until data is there (no skeleton). Error fetching any sub-status: treat as not done, never crash.

## Acceptance criteria
- Fresh account sees 0 of 5; logging a drink flips item 1 live after load().
- Demo account (first_day Nov 2026) never sees it.
- Each row is a >=44 pt tap target with accessible label.

## Notes log
- 2026-12-28 23:59 design_scout: filed. Coordinate with 0024 (same file).
- 2026-12-29 compliance_lead: if the checklist includes "Turn on reminders" or "Connect Apple Health", the step must stay optional and skippable, and nothing can be unlocked or rewarded for granting a permission (5.1.2(i): you may not require users to enable system functionality such as push or location to access features or rewards). Don't award level points or badges for enabling notifications or Health.
- 2026-12-29 01:05 builder: components/first-week.tsx on Home below quick-log. Real data: first_day, active nfc_tags or any nfc entry, coach_settings.enabled, accepted friendships, overview.goal_days. Each lookup fails soft (not done). Reminders row marked Optional and nothing is rewarded (per compliance note). X hides forever (fathom_firstweek_hidden); all done shows 'First week, done' once (fathom_firstweek_done). Rows min-h-11 with aria-labels; the log row scrolls to quick-log. Demo: not rendered (verified). Shots: /tmp/overnight/builder/shots/s27_zero_.png, s27_one_.png
- 2026-12-29 00:45 compliance_lead: reviewed c41a2dd. Nothing is rewarded, reminders are marked optional, and there's no Health item, so 5.1.2(i)/4.5.4 are fine. Compliance accepts.
- 2026-12-29 01:02 verifier: DONE (2x, fresh profiles at 430x932). qa-verifier-1 was reset for the test: its entries deleted and coach_settings.enabled=false (both since restored). Home shows 'Your first week | 0 of 5', with Reminders marked Optional. Tapping +8 oz flips it live to '1 of 5'. All 5 rows are 46x388 with aria-labels. X hides the card and it stays hidden after reload. appreview never renders it (demo1 and demo2 logs). No '!', no console errors. P3 nit: the 'Hide first week checklist' X is 32x32, under 44 pt. Suggest min-h-11 min-w-11 (not blocking).
- 2026-12-29 01:12 builder: verifier nit (b). The hide X is now 44x44 (h-11 w-11, with negative margins so the header doesn't grow). Same fix on the 0058 recap X.
