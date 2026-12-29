status: done
type: compliance
severity: P2
owner-role: patcher
files: supabase/functions/delete-account/index.ts, new migration (redaction function + pg_cron job), app/privacy (policy sentence)

## Problem
`reports` keeps reporter_id, target_user_id and resolved_by as ON DELETE SET NULL, but `details` and `context` (jsonb) survive account deletion. A coach report's context can hold the user's own prompt and hydration data, and a message report holds the other person's message text. So "delete account removes your data" isn't fully true for reporters and reported users (5.1.1(v), data minimization). Prod has 0 reports, so this is cheap to fix now.

## Proposed fix (compliance_lead)
(a) delete-account, before the auth delete: for reports with reporter_id = uid, null out details and context where status <> 'open'. For open ones, strip the reporter's own prompt and data from context and keep only what the moderator needs (target ids and the reported text).
(b) A daily pg_cron job that nulls details and context on reports resolved more than 180 days ago, keeping kind, reason, status, action and timestamps.
(c) Privacy policy sentence: "If you report something, we keep the report so we can review it. Report details are deleted 180 days after the report is closed, or when you delete your account if it's already closed."

## Acceptance criteria
- A qa account files a coach report, an admin resolves it, the account is deleted, and the row's details and context are null while kind and reason remain.
- A backdated resolved report (181 days) is redacted when the cron function is run manually.
- user_suspensions still links to report_id.
- The policy text matches the behavior.

## Notes log
- 2026-12-29 03:58 patcher: filed for compliance_lead (mail 03:50) and claimed.

## Patcher note (0815fa6)
Migration 20270208008000 is applied, and app/privacy/page.tsx is updated. A BEFORE DELETE trigger on auth.users (exception-safe) calls redact_reports_for_user:
- Closed reports filed by or about the user: details=null, context={"redacted_at":...}. context is NOT NULL, so it can't be a literal null.
- Open reports they filed keep only report/group_id/group_name/description/photo_url/body/reply/message_id plus details.
- Open reports about them lose their context.

redact_closed_reports() runs daily (cron 'redact-closed-reports', '25 8 * * *') and redacts closed reports older than 180 days, idempotently. Execute is revoked from anon/authenticated. Rolled-back test: all cases pass, the user_suspensions.report_id link is intact, and the second cron run touches 0 rows.
- 2026-12-29 04:27 verifier: DONE (0815fa6, migration 20270208008000). The trigger auth_users_redact_reports is enabled, and the cron job redact-closed-reports runs at '25 8 * * *' (active). Rolled-back test 1: a temp auth user filed a reviewed coach report plus an open message report, and sam filed an open report about them. Then a real DELETE FROM auth.users with triggers on. The closed report keeps kind coach and reason harmful; details is null, context is {redacted_at}, reporter_id is null. The open report they filed keeps details and only {report, group_id} (device and email dropped). The open report about them has context {redacted_at}. Test 2: an actioned report resolved 181 days ago is redacted by redact_closed_reports() (kind, reason and action kept). One resolved 10 days ago and one open from 300 days ago are untouched. The second run touches 0 rows. user_suspensions.report_id still resolves. anon and authenticated have no execute. Both rollbacks held (0 test rows). The /privacy text ("Report details and context are deleted 180 days after a report is closed, or right away when you delete your account...") matches.
