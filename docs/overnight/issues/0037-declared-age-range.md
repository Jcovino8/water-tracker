status: open
type: compliance
severity: P2
owner-role: builder
files: ios/App/App/App.entitlements, ios/App/App/ (new local Capacitor plugin in Swift), lib/native/*, app/(app)/layout or the first-launch gate, docs/app-store/REVIEW.md

## Problem
Texas SB 2420 (App Store Accountability Act) is enforceable since June 4, 2026, and Alabama and California start Jan 1, 2027 (Utah May 2027, Louisiana July 2027). Developers must use the store's age category and parental consent signal, not build their own check. Apple's notice says developers should use the Declared Age Range API, the PermissionKit Significant Change API, and the App Store server notification for withdrawn consent ([Apple, Update for Apps Distributed in Texas](https://developer.apple.com/news/?id=sg176nne)). Text of the law: https://statutes.capitol.texas.gov/Docs/BC/pdf/BC.121.v3.pdf (Sec. 121.052-121.056).

Fathom asks for nothing about age today. Terms say "You must be at least 13", but nothing enforces it. The app also has messaging, groups and friends (UGC), so the minor signal matters. This won't block App Review, but it's a legal exposure from day one in Texas.

## Rationale
- Sec. 121.054: the developer must verify each user's age category, and for minors, consent, using the store data.
- Sec. 121.055/056: use the data only for age restrictions, compliance and safety defaults. Delete it after verification. Good-faith reliance on store data is a safe harbor.
- No new npm package is allowed, so this has to be a small local Swift plugin registered in the app target (DeclaredAgeRange framework, iOS 26+; the app already builds with the iOS 26 SDK).

## Spec
1. Add the Declared Age Range capability (`com.apple.developer.declared-age-range` = true) to App.entitlements.
2. Add a local Capacitor plugin `AgeRange` with `request()`. It calls `AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18)` and returns `{ status: "shared" | "declined" | "unavailable", lowerBound?, upperBound?, parentalControls? }`. If the API is unavailable (older iOS or a non-applicable region), return `unavailable` without erroring.
3. Call it once, after sign-in on native and before Friends/Groups are first used (or at first launch). Behaviour:
   - Under 13: show a plain screen saying Fathom is for ages 13 and up, with Sign out and Delete account. Don't allow use.
   - 13-17: allow the app. Group invites are already friends-only, and there's no public discovery setting today, so nothing changes now. If a public profile or search feature is added later, it must default off for this band.
   - 18+, declined, or unavailable: no change.
4. Store only a coarse band on the device (e.g. `under13 | teen | adult | unknown`) plus a checked-at timestamp. Don't send the raw response to Supabase, PostHog or Groq. If a server flag is needed, store the band only.
5. Re-check when `significantChangeStatus` or the app's age rating changes. The PermissionKit Significant Change flow can be deferred, but leave a TODO and record it in the Notes log.
6. The App Store Server Notifications URL for `RESCIND_CONSENT` needs App Store Connect configuration. Log it under "Needs Jack" in docs/overnight/STATUS.md and don't build it now.

## Acceptance criteria
- The entitlement is present, and the app builds with `xcodebuild` for the simulator.
- On the simulator (sandbox), calling the plugin returns a result or `unavailable`, and never crashes or hangs launch.
- The under-13 path blocks use and offers Delete account. Verify with a mocked response.
- The teen, adult and unknown paths behave exactly as today.
- No age data shows up in PostHog events, coach requests or new DB columns beyond an optional coarse band.
- Typecheck and lint pass. No new npm packages. No exclamation points in the new copy.
- The privacy policy (0017) gets one sentence: "On iOS we may ask Apple for your age range to apply age protections. We keep only a broad age band and don't share it."

## Notes log
- 2026-12-29 00:20 compliance_lead: filed. Not a review blocker, so it's P2. Builder can sequence it after 0016 and 0033.
