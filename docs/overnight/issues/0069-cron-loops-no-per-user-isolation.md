status: done
type: bug
severity: P3
owner-role: patcher
files: public.coach_claim_notifications, public.refresh_all_habit_profiles, public.claim_weekly_reset_notifications, public.claim_creatine_reminders, public.demo_restore

## Problem
None of the cron batch functions isolate errors per user (no `begin ... exception when others` around each iteration). If any single user's row raises, for example from a bad tz string written before the timezone trigger existed, a null that a later migration assumed non-null, or a unique violation, the whole statement rolls back. The result is that nobody gets reminders that run, and the same failure repeats every 15 minutes. pg_cron logs it as failed, and nothing alerts. coach-reminders also bundles three claims in one edge call: coach_claim_notifications erroring throws before the weekly and creatine claims run (coach-push/index.ts:129-130).

## Repro
Today, all of them pass against prod. I ran each inside a rolled-back DO block and they returned 0/0/0/12 with no error. cron.job_run_details shows only successes. This is hardening, not a live outage.

## Proposed fix
In each loop body:
```sql
begin
  perform public.refresh_habit_profile(u);
exception when others then
  raise warning 'refresh_habit_profile % failed: %', u, sqlerrm;
end;
```
For the set-returning claim functions, which are single queries, wrap the per-user insert/return in a plpgsql loop with the same block. Alternatively, make coach-push call each claim RPC independently and log errors instead of throwing. Optionally add a daily check job that inserts into an alerts table when cron.job_run_details has failures.

## Acceptance criteria
- One user with deliberately bad data (simulated in a rolled-back tx) doesn't stop the others from being processed.

## Notes log
- 2026-12-29 bug_hunter: filed from function review and a rolled-back execution test.
- 2026-12-29 patcher (82fa9aa; migration 20270208005000 applied; coach-push **v15** deployed, live matched HEAD v14 before): each per-user loop body in coach_claim_notifications, claim_weekly_reset_notifications, claim_creatine_reminders, refresh_all_habit_profiles and demo_restore (both per-account loops; the subtransaction also rolls back its trigger toggles) now runs in a begin/exception block that raises a warning and skips that user. coach-push logs a coach_claim_notifications error instead of throwing, so the weekly and creatine claims still run. Verified in a rolled-back txn: baseline refresh 12 and claims 0/0/0. With a temp trigger on habit_profiles that raises for one user, refresh returned 11 with no abort. The claims are unchanged (0/0/0), and demo_restore returns {"restored": []}. The claim wrappers are checked structurally only, because no user is claimable at this hour. Cron path smoke test via pg_net: 200 {"claimed":0,"sent":0,"failed":0}. Not done: an error raised by a driving query itself still aborts, and there's no alerts job (optional).
- 2026-12-29 05:54 verifier: DONE. The live function bodies have per-user exception handlers: coach_claim_notifications 2, demo_restore 2, and claim_weekly_reset_notifications, claim_creatine_reminders and refresh_all_habit_profiles 1 each. coach-push logs each claim error and continues (index.ts:141-145). The demo restore ran fine in today's regressions.
