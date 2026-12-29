status: review
type: feature
severity: P2
owner-role: builder
files: ios/App/App/Info.plist, ios/App/App/AppDelegate.swift, ios/App/App/LogWaterIntent.swift (new), ios/App/App.xcodeproj/project.pbxproj, app/(app)/quick/page.tsx

## Problem
Every top water tracker (WaterMinder, Waterllama, Nami) lets people log without opening the app UI: Home/Lock Screen widgets, Siri/Shortcuts, Control Center. Fathom already has a one-tap target `/quick?oz=bottle|<n>` (app/(app)/quick/page.tsx, "for Home Screen / Shortcuts / long-press") but the iOS shell exposes none of it: no UIApplicationShortcutItems, no App Intents. This is the cheapest path to "fewest taps" off-tag (tag not nearby, or Android-less friend). Full WidgetKit widgets are a later, larger issue.

## Spec
1. Home Screen quick actions (long-press app icon), static in Info.plist `UIApplicationShortcutItems`:
   - type `app.fathom.log.bottle`, title `Log my bottle`, icon system `drop.fill` (UIApplicationShortcutItemIconSymbolName)
   - type `app.fathom.log.8`, title `Log 8 oz`, icon `plus.circle`
   - type `app.fathom.coach`, title `Ask coach`, icon `bubble.left`
   Handle in AppDelegate/SceneDelegate (`windowScene(_:performActionFor:)` and launch options) by routing the webview to `/quick?oz=bottle`, `/quick?oz=8`, `/coach` via the existing SceneDelegateProxy deep-link path used for Universal Links.
2. App Intents (iOS 16+, in the main app target, no extension): `LogBottleIntent` ("Log my bottle in Fathom") and `LogWaterIntent(ounces: Int)` with `openAppWhenRun = true`, each opening the same /quick routes. `FathomShortcuts: AppShortcutsProvider` with phrases: `Log my bottle in \(.applicationName)`, `Log water in \(.applicationName)`. Shortcut tile title `Log my bottle`, system image `drop.fill`.
3. /quick success screen copy stays; after success it already returns to Home.
4. Signed-out: /quick should route to /login and after login resume the quick log once (check current behavior; if it logs nothing, show `Log in to log water` on the login screen subtitle).

## Acceptance criteria
- `xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator build` succeeds.
- In Simulator: long-press icon shows 3 actions; "Log my bottle" logs one bottle and lands on Home with the toast/state updated. Shortcuts app lists "Log my bottle".
- No new entitlements beyond existing; no new packages.

## Notes log
- 2026-12-29 00:30 design_scout: filed. Competitor refs: WaterMinder/Waterllama list Home+Lock widgets, Siri Shortcuts, Control Center (App Store listings, Dec 2026).
- builder: 7c73146.
  - Info.plist UIApplicationShortcutItems: Log my bottle (drop.fill), Log 8 oz (plus.circle), Ask coach (bubble.left).
  - SceneDelegate handles willConnectTo (cold launch) and performActionFor.
  - LogWaterIntent.swift adds FathomRouter, LogBottleIntent, LogWaterIntent(ounces 1-128) and FathomShortcuts. All use openAppWhenRun.
  - FathomRouter navigates in-page with evaluateJavaScript to fixed routes only, so /quick treats these as trusted. Crafted fathom:// links still get the 0108 confirm. A cold launch is held until the first page finishes loading (KVO on isLoading in FathomBridgeViewController).
  - The simulator build SUCCEEDED. The bundle's Info.plist has 3 shortcut items, and Metadata.appintents lists LogBottleIntent, LogWaterIntent and 'Log my bottle in ${applicationName}'. Installed on the booted iPhone 18 Pro.
  - Signed out: app-shell sends you to /login?next=/quick?oz=..., and after login /quick logs once (same-origin referrer).
  - NOT verified: long-pressing the icon and the Shortcuts app UI. Those need a manual Simulator gesture.
  - The native shell loads the production Vercel URL, so it only picks up web changes after a deploy.
- 2026-12-29 02:02 compliance_lead: reviewed 7c73146. This helps 4.2: real native entry points, and server caps still apply on trusted routes. One copy fix: the LogBottleIntent description "Logs one of your primary bottle in Fathom." is ungrammatical and shows in the Shortcuts app, so change it to "Logs your primary bottle in Fathom." No exclamation points; other copy OK. I added quick actions and Siri to REVIEW row 4.
- 2026-12-29 05:40 verifier: build-level checks PASS. The 05:06 regression build has Info.plist UIApplicationShortcutItems (Log my bottle / Log 8 oz / Ask coach), and Metadata.appintents lists LogBottleIntent, LogWaterIntent and "Log my bottle in ${applicationName}"; my build installs and launches on the simulator. The interactive ACs (icon long-press, Shortcuts app, notification long-press actions) need manual Simulator UI or a device. simctl push still fails with "Source is not authorized" because nobody has tapped Allow in the Simulator, and simctl privacy has no notifications service. Kept in review and listed under Needs Jack for a device check. Not a regression.
