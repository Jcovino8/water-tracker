status: done
type: security
severity: P3
owner-role: patcher
files: reports table (policy reports_insert_own), notify_new_report trigger

## Problem
Users insert into `public.reports` directly (with_check is only `reporter_id = auth.uid()`). Two gaps:
1. There's no rate limit. Each row fires notify_new_report, which inserts a coach_notification and calls net.http_post to coach-push, which sends a push to the moderator. A script can fire thousands of pushes at the moderator's phone and fill coach_notifications. `context` is unbounded jsonb, so it's also a storage-abuse vector.
2. The reporter controls `status`. They can insert a report already marked 'dismissed' or 'actioned', which a moderation queue filtering on open reports (see 0034) would hide.

## Proposed fix
A BEFORE INSERT trigger on reports that forces `new.status := 'open'` and `new.created_at := now()`, rejects when the reporter already filed 10 reports in the last hour (errcode P0001, "You've sent a lot of reports. We'll review them soon."), and rejects when `pg_column_size(new.context) > 4096`. Alternatively, revoke direct insert and add a `submit_report` RPC that does the same, and update components/report-sheet.tsx to use it.

## Acceptance criteria
- An 11th report within an hour fails with a friendly message and no push is sent.
- Inserting with status 'dismissed' stores 'open'.
- The normal report flow in the report sheet still works.

## Notes log
- 2026-12-29 bug_hunter: filed from policy and constraint review. Not exercised, to avoid pinging the moderator at night.
- 2026-12-29 patcher: migration 20270208002500_reports_guard.sql is live. A BEFORE INSERT trigger on reports (invoker, client roles only) forces status 'open', created_at now(), resolved_* and action to null, and reporter_id to auth.uid(). It rejects context over 8 KB and an 11th report in a rolling hour (P0001, friendly copy, shown by report-sheet's setError). notify_new_report is AFTER INSERT, so rejected rows send no push. Verified in a rolled-back transaction as sam (pg_net only sends after commit, so the moderator wasn't pinged): an insert with status 'dismissed' and action 'x' stored open/null; the 11th was rejected; a 9 KB context was rejected. The report-sheet client is unchanged and compatible.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). As authenticated qa: inserting with reporter=B, status 'dismissed', action 'x' stores status open, reporter=qa, action null. Reports 2-10 insert, and the 11th raises "You've sent a lot of reports. We'll review them soon." No commit, so no push.
