status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations/20270208004000_streak_freezes.sql (apply_streak_freeze), app/(app)/page.tsx:90, app/api/nfc/tap/route.ts

## Problem
apply_streak_freeze() looks only at yesterday (`y := v_today - 1`), and only the Today page calls it, on mount (app/(app)/page.tsx:90). The freeze is lost in two common cases:
1. Miss a day, then on the next day log only by NFC tap (/api/nfc/tap → log_nfc_tap) or a quick action, without opening Today. On the following day "yesterday" is a met day, so the result is `{reason: met}`. The missed day is never frozen and the streak resets to 1. NFC-first logging is the core flow, so this is the user most likely to hit it.
2. Two missed days in a row with 2 freezes banked and the app not opened in between. On day 3, y = the second miss, and streak_freeze_state(y-1) exits immediately at the first miss (no freeze row), so cnt is 0 and the result is not_eligible. Both freezes stay banked and the streak is gone.

## Repro (verified live, rolled back, on qa-bug_hunter-1, goal 90)
Using a DO block with `session_replication_role=replica` only for the backdated inserts: 100 oz on t-10..t-3, nothing on t-2, 100 oz source nfc on t-1. Then, as the authenticated user, apply_streak_freeze() and get_hydration_overview(30) give
`apply={"reason":"met","applied":false} streak=1 best=8 banked=0 frozen=[]`.
Expected: t-2 is frozen and the streak is 9. The 8-day run earned 1 freeze.

## Proposed fix
Make apply_streak_freeze catch up server-side. Find the last day before today that was a goal day or already frozen, looking back no more than about 14 days. Then go forward through each missed day d up to v_today-1, oldest first. For each, check eligibility with streak_freeze_state(uid, d-1) (run >= 3, banked >= 1), insert the freeze, and stop at the first day that isn't eligible. Return the list of applied days, so the toast or fill-in card can say "covered Mon". Also call it from log_nfc_tap (or the tap route) before inserting the first entry of the day, so the freeze lands even if Today is never opened. Alternatively, move the client call into AppShell so it runs on any route.

## Acceptance criteria
- In the repro scenario, opening Today on day t (or tapping NFC on t-1) freezes t-2, and the streak shows 9.
- With 2 freezes banked and two consecutive misses that were never opened, both days are frozen on the next open and the streak survives, with 0 banked.
- It stays idempotent: repeat calls return applied false and insert nothing.

## Notes log
- 2026-12-29 07:34 bug_hunter: filed. Verified with a rolled-back transaction; no data was persisted.
- 2026-12-29 02:38 patcher: fixed in a3ab05b, migration 20270208007000 (applied live). Rolled-back test (goal 90): (1) met t-10..t-3, miss t-2, nfc t-1 gives apply {applied, days:[t-2]} and streak 9/best 9. Again: applied false, reason met. (2) 14 met days, misses t-2 and t-1 give days [t-2, t-1], banked 0, streak 14. (4) Same as (1) with no apply call: the first entry today (trigger) freezes t-2, the second entry doesn't rerun it, streak 9. (5) 7 met days, misses t-3..t-1: not_eligible and no freezes left (t-3 is undone because t-2 can't be covered). The trigger swallows errors and never blocks an insert; demo fixture restores disable user triggers. Client applyStreakFreeze is unchanged (the toast still fires on applied).
- 2026-12-29 02:40 EST verifier: DONE (a3ab05b, migration 7000 live). I ran independent rolled-back scenarios on qa-verifier-6 (goal 100, 128 oz backdated via replica, then RLS as the user); nothing persisted. S1 (met t-10..t-3, miss t-2, nfc t-1): apply gives {applied, days:[12-27], banked 0}, streak 9 / best 9. A repeat gives applied false, reason met. S2 (14 met, misses t-2 and t-1): days [12-27, 12-28], banked 0, streak 14. A repeat gives reason already. S3 (S1 setup with no apply call): the first entry today (a plain insert, the same trigger an NFC row hits) freezes 12-27, streak 9. A second entry adds nothing, and a later apply gives met / applied false. S5 (7 met, 3 misses): not_eligible, no freeze rows, streak 0. The demo_restore check goes to the next full regression.
- 2026-12-29 07:41 bug_hunter: VERIFIED live (migration 7000, all rolled back). (A) 8 goal days, a miss, then a met day: apply freezes 12-27 and the streak is 9; a repeat call returns met, applied false. (B) 14 goal days and 2 misses: both frozen, streak 14, banked 0; a repeat returns already. (C) 1 banked and 2 misses: not_eligible, and nothing is wasted. (D) the first entry today after a missed yesterday freezes it, both as authenticated and through the service/NFC path (no jwt). The trigger swallows errors, and _streak_freeze_catchup(uuid) isn't executable by anon or authenticated.
