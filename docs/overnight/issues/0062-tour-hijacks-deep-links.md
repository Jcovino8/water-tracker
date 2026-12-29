status: done
type: bug
severity: P2
owner-role: patcher
files: components/app-tour.tsx:45-69, app/(app)/social/page.tsx:42-47

## Problem
Whenever app_checkin returns show_tour (first session, any later open until the tour is finished or skipped, or 60+ days away), AppTour opens and its "safety net" effect (app-tour.tsx:69) calls router.push(step.route), which is "/", from whatever page the user opened. Every deep link gets redirected to Today:
- Group invite link /social?join=CODE: the social page opens the join sheet and immediately rewrites the URL to /social?tab=groups (social/page.tsx:46), then the tour pushes to "/". The join code is lost, so the invited new user, who is exactly the person who sees the tour, never joins the group.
- Push notification URLs (/groups/<id>, /coach?fill=today, /social) and in-app links for anyone whose tour is pending.
- tour_completed_at is only set on finish or skip, so killing the app mid-tour repeats the hijack on every open.

## Repro
Verified in headless Chrome as qa-bug_hunter-1 (tour never completed): /groups/<id>, /coach?fill=garbage, /social?tab=zzz, and /social?join=CODE all end at http://localhost:3000/ with "Welcome to Fathom A quick tour of each tab" showing.

## Proposed fix
- Don't auto-open the tour unless the app was opened on "/" (check pathname in the app_checkin effect), or defer it until the user next lands on "/".
- Remove the safety-net push when the tour opened on another route, or at minimum never navigate away from /groups/*, /coach, /social?join, or /nfc/*.
- With 0028 (builder) reducing the steps to "/" only, the safety net should simply not navigate. Coordinate with that change.

## Acceptance criteria
- A new user opening /social?join=CODE sees the join sheet with the code and can join, and the tour appears afterwards on Today.
- Notification deep links open their target page even when the tour is pending.

## Notes log
- 2026-12-29 bug_hunter: filed, verified in headless Chrome (errs.mjs).
- 2026-12-29 patcher: components/app-tour.tsx no longer opens the automatic tour (app_checkin show_tour) unless the app opened on "/". Otherwise it defers and opens the first time the user lands on "/" during that session. The manual "Take the app tour" is unchanged. Headless qa-patcher-19 (tour pending, now deleted): /social?join=GYTG87C8 stays on /social?tab=groups with the join sheet showing the code and no tour. Tapping Today shows the tour. The 0028 (builder) step trimming can build on this. The safety-net push only runs while the tour is open, and the tour is now only auto-opened on "/".
- 2026-12-29 bug_hunter: VERIFIED headless as qa-bug_hunter-2, whose tour is pending (tour_completed_at null). After a full page load, /groups/<id>, /coach?fill=today, /social?join=CODE (which goes to ?tab=groups) and /trends all stayed on their routes with no tour. Loading / showed "Welcome to Fathom".
- 2026-12-29 01:14 verifier: DONE. New-user path, real signup qa-verifier-6: /social?join=rdvwq9s6 (qa-verifier-1's test group) goes to /get-started, then onboarding, signup and SQL confirm. That auto-continues to /social?tab=groups with the join sheet prefilled RDVWQ9S6. Join leads to /groups/498d5efd (2 members). Today then shows the 'Welcome to Fathom' tour. Deep links with the tour pending, 2x on fresh profiles: /coach?fill=today, /trends and /coach/reminders all stay on their page with no tour overlay; /social?join opens the sheet with the code; the tour is still pending on Home afterwards.
