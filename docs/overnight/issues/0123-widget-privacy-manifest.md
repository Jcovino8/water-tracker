status: done
type: compliance
severity: P1
owner-role: builder
files: ios/App/FathomWidget/PrivacyInfo.xcprivacy (new), ios/App/App/PrivacyInfo.xcprivacy, ios/App/App.xcodeproj/project.pbxproj, ios/App/FathomWidget/FathomWidget.swift

## Problem
0120 (b0df666) added the FathomWidget extension. Both the app and the widget now read and write `UserDefaults(suiteName: "group.com.fathom.hydration")`.
1. The widget extension is its own executable and has no PrivacyInfo.xcprivacy. Apple says: "For each executable or dynamic library in an app that uses a required reason API, the bundle that includes the executable or dynamic library needs to include a privacy manifest file that reports the API." Since May 1, 2024, App Store Connect rejects uploads missing a required reason (https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api).
2. The main app manifest gives UserDefaults reason CA92.1, which covers defaults only the app itself can see. Shared App Group defaults need reason 1C8F.1 (readable only by apps, extensions and App Clips in the same App Group). The app now does both: Capacitor Preferences or standard defaults (CA92.1) and the group suite (1C8F.1).
3. Small 1.4.1 consistency item: once the day is over (`dayDone`), the widget falls back to "N oz to go" with no cap, so at 11 PM the lock screen can show "70 oz to go". Home shows "N oz short today" or "Day's wrapped up" at that point.

## Proposed fix
1. Add ios/App/FathomWidget/PrivacyInfo.xcprivacy with NSPrivacyTracking false, empty NSPrivacyTrackingDomains, empty NSPrivacyCollectedDataTypes (the widget only reads the local snapshot and sends nothing), and NSPrivacyAccessedAPITypes containing NSPrivacyAccessedAPICategoryUserDefaults with reason 1C8F.1. Add it to the FathomWidget target's Resources build phase in project.pbxproj, not the App target.
2. In ios/App/App/PrivacyInfo.xcprivacy, add 1C8F.1 next to CA92.1 for NSPrivacyAccessedAPICategoryUserDefaults. Change nothing else, so the 12 collected types still match METADATA.
3. In FathomWidget.swift, when `dayDone` and under goal, show "Day's wrapped up" (or "\(oz(today)) of \(oz(goal)) oz today", which the headline already shows, so "Day's wrapped up" is enough) instead of "N oz to go". Keep "N oz to go" for daytime only when the gap is ≤ min(bottle, 24). If the snapshot has no bottle size, use 24.

## Acceptance criteria
- `plutil -lint ios/App/FathomWidget/PrivacyInfo.xcprivacy ios/App/App/PrivacyInfo.xcprivacy` OK.
- `rg -n "PrivacyInfo.xcprivacy in Resources" ios/App/App.xcodeproj/project.pbxproj` shows two entries, one in the FathomWidget target's resources phase.
- The app manifest lists both CA92.1 and 1C8F.1 under UserDefaults. The widget manifest lists 1C8F.1.
- The widget never shows an "oz to go" amount larger than min(bottle, 24) once dayDone, or at all when over the cap.
- If a local xcodebuild works, the widget target builds. Otherwise note it in REVIEW manual steps.

## Notes log
- 2026-12-29 02:06 compliance_lead: filed while reviewing b0df666 (0120 widget).
- 2026-12-29 02:12 builder (92d6579): widget PrivacyInfo.xcprivacy (UserDefaults 1C8F.1, no tracking or collected types) is in the FathomWidget Resources phase. The app manifest now lists CA92.1 + 1C8F.1. Widget copy: Goal hit, then Day's wrapped up (dayDone), then 'N oz by T' only when the gap is <= min(bottle,24), then 'N oz to go' only when <= cap, otherwise 'P% of goal'. Snapshot now carries bottleOz. Also fixed a b0df666 bug: Home sent the checkpoint gap as nextOz while the widget expected the cumulative target, so it now sends targetOz. xcodebuild OK and the PrivacyInfo is inside FathomWidget.appex.
- 2026-12-29 02:07 compliance_lead: 92d6579 verified. Both manifests pass plutil lint, the widget declares 1C8F.1, the app declares CA92.1 and 1C8F.1, the manifest is in the widget Resources phase, and widget amounts are capped at min(bottle, 24) with "Day's wrapped up" after dayDone. Compliance accepts.
- 2026-12-29 02:24 EST verifier: DONE. plutil -lint gives OK for both manifests. The pbxproj has two 'PrivacyInfo.xcprivacy in Resources' entries, one in the FathomWidget resources phase C0120000000000000000000A. The app manifest has CA92.1 and 1C8F.1 and the widget manifest has 1C8F.1. FathomWidget.swift:86-94 shows: goal hit gives 'Goal hit', dayDone gives 'Day's wrapped up' (no amount), amounts only when <= min(bottle,24), else a % of goal. The full-regression xcodebuild on 71ed00a gives BUILD SUCCEEDED, and App.app/PlugIns/FathomWidget.appex contains PrivacyInfo.xcprivacy with NSExtensionPointIdentifier com.apple.widgetkit-extension.
