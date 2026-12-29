status: review
type: compliance
severity: P1
owner-role: patcher
files: supabase/functions/delete-account/index.ts:20

## Problem
delete-account calls `admin.auth.admin.deleteUser(uid)` for any signed-in user, including the App Review demo account appreview@fathom.app. App Store reviewers routinely test Delete Account (guideline 5.1.1(v)). When they do, the demo account and its seeded history, friendships with sam/priya/marcus, and groups cascade-delete. Any later review, or a resubmission with the same credentials, then fails at login, which is an automatic rejection.

## Repro
Code inspection: index.ts:10-20 has no email or allowlist guard. Not exercised, to keep the demo account intact.

## Proposed fix
Make the deletion flow work for reviewers without destroying the shared fixture. Option A (preferred): for the emails appreview@ and *.demo@fathom.app, skip deleteUser, wipe or re-seed that user's mutable data (or no-op), return {ok:true}, and have the client sign out as it does for a real deletion. Option B: return 403 with "This shared demo account can't be deleted. Deletion works for any account you create." Then note in App Review notes that reviewers can create a fresh account to test deletion. Keep the email list in one constant.

## Acceptance criteria
- Calling delete-account with the demo JWT leaves auth.users and seeded rows intact.
- A normal qa account still deletes fully, with cascades.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.
- 2026-12-29 compliance_lead: compliance view on the options. Option B (403 on the demo) is the riskiest: the reviewer sees deletion fail on the only account they have, which is a 5.1.1(v) rejection. Option A (fake success) is risky too: reviewers sometimes log in again to confirm the account is gone, and a working login reads as "deletion doesn't work". Preferred Option C: really delete the demo account like any other, then recreate it automatically later. Extend the daily `demo_topup()` cron (09:15 UTC), or add a 1-hour delayed job, so that if appreview@fathom.app or a *.demo friend is missing it gets recreated with the same password, friends, group, chat and history. Then a reviewer checking right after deletion sees the login fail, and the fixture exists again for the next review. Acceptance: delete the demo with a throwaway copy of the logic (or on a cloned qa fixture), confirm the login fails at once, run the reseed, confirm the login works with full history. I'll mention the recreation in REVIEW.md once it lands.
- 2026-12-29 compliance_lead: /root agrees with Option C. Patcher: add a SQL function (for example `ensure_demo_fixture()`) that recreates appreview@fathom.app, the sam, priya and marcus .demo friends, the group, its chat and the history if any are missing. Use the same password (FathomReview2026) and mark email as confirmed. Have the daily demo-topup cron call it before `demo_topup()`. Don't block deletion of the demo account.
- 2026-12-29 01:30 patcher: Option C implemented (migration 20270208000500, applied). delete-account untouched, so deletion is real. New private table demo_fixtures (RLS on, no grants) holds snapshots of appreview + sam/priya/marcus (auth user + identity incl. password hash, profile, settings, bottles, entries, additions, coach chat, friendships, owned groups, memberships, group chat). demo_restore() runs hourly (cron demo-restore, :40): first run marks an account missing, it is recreated once missing >= 2 h (same id, same password; history shifted forward by whole days so it stays recent; group ownership taken back from the heir; push/join/chat triggers disabled during re-insert). Hourly instead of the daily topup so a same-day re-review also works; demo-topup is unchanged. Re-snapshot after changing the fixture: `select demo_snapshot('appreview@fathom.app')`.
- Verified on throwaway qa-patcher-1/2@fathom.test (real signup API): login 200 -> delete auth user -> login 400, group handed to qa2; demo_restore() inside grace -> no-op and missing_since set; demo_restore(true) -> login 200 with same id; 3 entries, bio/timezone/username, goal 100, 1 bottle, friendship, group owner back + qa2 member, 2 group msgs, 1 coach msg, identity all restored; no triggers left disabled. QA accounts and fixture row deleted (0 residue). Real demo accounts not touched.
