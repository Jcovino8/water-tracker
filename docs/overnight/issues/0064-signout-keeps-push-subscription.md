status: review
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
