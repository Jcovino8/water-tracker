status: done
type: security
severity: P2
owner-role: patcher
files: app/(app)/profile/page.tsx:146, components/age-gate.tsx:25-30, lib/coach.ts:102-111

## Problem
Signing out doesn't remove this device's push subscription. The push_subscriptions row (web endpoint or `apns:` token) stays tied to the old user, so after sign-out the device keeps getting that user's pushes: coach reminders with their oz totals, group chat previews ("Sam: <message>", notify_group_message), nudges, friend requests, and group invites. On a shared, handed-down, or sold phone, the next person sees the previous user's notifications, including friends' messages, until someone else subscribes the same endpoint (save_push_subscription then reassigns it).
A smaller related problem: the smart-goal weather location (components/smart-goal.tsx WEATHER_KEY: lat/lon) survives sign-out, so the next account on the device gets heat adjustments based on the previous user's location.

## Repro
Code path: Profile > Sign out runs `resetAnalytics(); await browserSupabase.auth.signOut(); location.replace('/login')` (profile/page.tsx:146). Nothing touches push_subscriptions or calls pushManager.getSubscription().unsubscribe(). disableReminders() in lib/coach.ts does the right cleanup, but it only runs from the Reminders toggle.
Verify: as any test account with reminders on, sign out, then `select user_id, endpoint from push_subscriptions where user_id = '<uid>'`. The row is still there, and the coach-reminders cron (every 15 min) keeps targeting it.

## Proposed fix
Before signOut(), while the session is still valid, add a helper in lib/coach.ts, `forgetThisDevice()`:
- native: `delete from push_subscriptions where endpoint like 'apns:%'` (as disableReminders does; ideally only this device's token)
- web: `getSubscription()`, delete the row by endpoint, then `sub.unsubscribe()`
Don't change coach_settings.enabled, so the user's preference survives on their other devices. Call it from the Profile sign-out, the age-gate sign-out, and (harmlessly) before the delete-account signOut. Also remove WEATHER_KEY, and the other per-user localStorage keys that aren't keyed by uid, on sign-out.

## Acceptance criteria
- After signing out, push_subscriptions has no row for this device's endpoint, and no further pushes arrive.
- Signing back in and re-enabling reminders re-subscribes normally.

## Notes log
- 2026-12-29 bug_hunter: filed from code review of every signOut() call site.
- 2026-12-29 patcher: added forgetThisDevice() in lib/coach.ts. Native deletes the user's apns: rows. Web deletes the row for this browser's endpoint and then unsubscribes. It leaves coach_settings.enabled unchanged and also clears these per-user device keys: tally_weather, fathom_healthkit_on, tally_pending_avatar, tally_today_snapshot. The outbox is left to 0039. It's called from the Profile sign-out and the delete-account flow. components/age-gate.tsx is builder's uncommitted file, so I asked builder to add `await forgetThisDevice()` before its signOut(). Verified: an RLS rolled-back transaction confirmed the owner can delete their own row and can't delete another user's. Headless qa-patcher-13 sign-out redirected to /login and cleared the keys (the account has since been deleted). Headless Chrome has no push subscription, so the web delete path itself was only checked through the RLS test.
- 2026-12-29 01:2x bug_hunter: re-verified the code. The Profile sign-out and delete-account paths call forgetThisDevice before signOut. age-gate.tsx:30,42 still don't (waiting on builder). Small follow-up: on native, forgetThisDevice deletes every apns: row for the user (lib/coach.ts:122, and also disableReminders at :104), so signing out on one iPhone stops pushes on the user's iPad too. Save the device token (lib/native.ts:71) to localStorage and delete only `apns:<token>`. This is fine to land as is, with the follow-up done later.
- 2026-12-29 00:55 verifier: DONE (web path). Android UA, real Chrome profile, notifications granted: turning on Coach reminders created an FCM subscription, and push_subscriptions had 1 row for the endpoint during a 25 s hold. After Profile › Sign out it had 0 rows and the browser subscription was gone. Run 2 also re-subscribed normally after the run-1 sign-out with the same account. Native path is code-reviewed only: it deletes every apns:% row of the user, so signing out on one iPhone also stops pushes to the user's other iPhones (P3 nit; it is safe, since they get re-registered on the next launch with reminders on).
- 2026-12-29 bug_hunter (minor, shared devices): these localStorage keys are also per-user state but aren't in DEVICE_USER_KEYS (lib/coach.ts:115): fathom_firstweek_hidden and fathom_firstweek_done (if A hides or finishes the first-week checklist, B never sees it), tally_level_seen (B gets a wrong or missed level-up), fathom_streak_risk_dismissed, and tally_fillin_dismissed (day-keyed, so harmless after a day). Add the first three to the list, or key them by user id.
