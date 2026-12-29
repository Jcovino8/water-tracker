status: review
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
