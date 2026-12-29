status: open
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
