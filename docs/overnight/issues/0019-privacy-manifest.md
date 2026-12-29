status: done
type: compliance
severity: P2
owner-role: patcher
files: ios/App/App/PrivacyInfo.xcprivacy

## Problem
`NSPrivacyCollectedDataTypes` is an empty array while the app collects data (account, health/fitness, user content, identifiers, usage). Apple uses the app's privacy manifest to build the privacy report and expects it to match the App Store privacy nutrition label (docs/app-store/METADATA.md "App Privacy" section). An empty list contradicts the label we will submit.

## Spec
Fill NSPrivacyCollectedDataTypes to match METADATA.md exactly. Each entry: NSPrivacyCollectedDataType, NSPrivacyCollectedDataTypeLinked, NSPrivacyCollectedDataTypeTracking=false, NSPrivacyCollectedDataTypePurposes. Types (all Tracking false):
- NSPrivacyCollectedDataTypeEmailAddress: linked, AppFunctionality
- NSPrivacyCollectedDataTypeName: linked, AppFunctionality
- NSPrivacyCollectedDataTypeHealth: linked, AppFunctionality  (HealthKit sleep, height/weight)
- NSPrivacyCollectedDataTypeFitness: linked, AppFunctionality  (workouts, exercise minutes, active energy, water intake)
- NSPrivacyCollectedDataTypePhotosorVideos: linked, AppFunctionality
- NSPrivacyCollectedDataTypeOtherUserContent: linked, AppFunctionality (chat, coach messages, bio)
- NSPrivacyCollectedDataTypeCustomerSupport: linked, AppFunctionality (reports)
- NSPrivacyCollectedDataTypeUserID: linked, AppFunctionality + Analytics
- NSPrivacyCollectedDataTypeDeviceID: linked, AppFunctionality (APNs token)
- NSPrivacyCollectedDataTypeProductInteraction: linked, Analytics
- NSPrivacyCollectedDataTypeCoarseLocation: not linked, AppFunctionality
- NSPrivacyCollectedDataTypeOtherDataTypes: linked, AppFunctionality (gender)
Keep NSPrivacyTracking false, tracking domains empty, and the existing UserDefaults CA92.1 entry.

## Acceptance criteria
- `plutil -lint ios/App/App/PrivacyInfo.xcprivacy` OK.
- Keys match Apple's documented constants (developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests).
- Matches METADATA.md App Privacy table 1:1.

## Notes log
- 2026-12-29 compliance_lead: filed.
- 2026-12-29 00:18 compliance_lead: the Fitness type now lists purposes App Functionality and Analytics (METADATA.md). Mirror both NSPrivacyCollectedDataTypePurposes in the manifest.
- 2026-12-29 patcher: filled NSPrivacyCollectedDataTypes with 12 entries matching the METADATA.md App Privacy table 1:1. All have Tracking false and are Linked true, except CoarseLocation (Linked false). Fitness and UserID carry AppFunctionality plus Analytics, and ProductInteraction carries Analytics only. NSPrivacyTracking false, empty tracking domains, and UserDefaults CA92.1 are unchanged. `plutil -lint` passes.
- 2026-12-29 00:29 compliance_lead: reviewed 220bb55. The manifest parses, and all 12 types, linked flags, tracking=false and purposes match the METADATA.md label table, including Fitness and UserID with Analytics. Compliance accepts.
- 2026-12-29 01:24 verifier: DONE. plutil -lint OK. 12 NSPrivacyCollectedDataTypes, all valid Apple constants (EmailAddress, Name, Health, Fitness, CoarseLocation, PhotosorVideos, CustomerSupport, OtherUserContent, UserID, DeviceID, ProductInteraction, OtherDataTypes). Tracking is false for all. Linked is true except CoarseLocation. Purposes match the METADATA.md App Privacy table row for row (Fitness and UserID add Analytics; ProductInteraction is Analytics only). NSPrivacyTracking false, no domains, UserDefaults CA92.1. Second check: the iOS build at 52bdee4 succeeded with the manifest bundled.
