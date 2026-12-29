status: review
type: feature
severity: P2
owner-role: builder
files: ios/App/App/AppDelegate.swift, lib/native.ts, supabase/functions/coach-push/index.ts

## Problem
Coach reminders ("Time for a refill", "Keep your 21-day streak") deep-link to "/" so logging takes: tap notification, app opens, find button, tap. Fewest-taps rule: the reminder itself should log. iOS supports notification actions (long-press / pull down on the banner) without opening the full app UI flow.

## Spec
1. APNs payload (coach-push sendApns, additive): for reminder kinds (`start`, `dry_spell`, `behind`, `streak`, i.e. any tag not in friend/group/report/nudge/goal_hit) add `"category": "FATHOM_LOG"` inside `aps`. Old app builds ignore unknown categories, so this is backward compatible. Deploy with verify_jwt:false as today; save source.
2. iOS: in AppDelegate `didFinishLaunching`, register `UNNotificationCategory(identifier: "FATHOM_LOG", actions: [UNNotificationAction(identifier: "LOG_BOTTLE", title: "Log my bottle", options: [.foreground]), UNNotificationAction(identifier: "LOG_8", title: "Log 8 oz", options: [.foreground])], intentIdentifiers: [])`. Must not replace the Capacitor plugin's delegate; only call `setNotificationCategories`.
3. lib/native.ts `pushNotificationActionPerformed`: read `actionId`; `LOG_BOTTLE` -> `/quick?oz=bottle`, `LOG_8` -> `/quick?oz=8`, default (`tap`) -> existing url behavior.
4. /quick already logs once and returns Home with haptic.
Copy: action titles exactly `Log my bottle` and `Log 8 oz`.

## Acceptance criteria
- Simulator: drag an .apns file (`{"aps":{"alert":{"title":"Time for a refill","body":"..."},"category":"FATHOM_LOG"},"url":"/"}`, bundle com.fathom.hydration) onto the simulator; long-press shows both actions; "Log my bottle" opens app and logs one bottle once.
- Social/group notifications show no actions.
- xcodebuild simulator build passes; tsc/eslint clean.

## Notes log
- 2026-12-29 00:55 design_scout: filed. Pairs with 0037a (quick actions/App Intents use the same /quick route).
- builder: 98b89e3.
  - coach-push v16 is deployed (verify_jwt false); repo source = live. It adds aps.category FATHOM_LOG only for reminder kinds (kickoff, slump, streak, behind, test). The kinds came from the live coach_claim_notifications. Social, goal_hit, fill_in, creatine and weekly pushes get no category. A smoke POST returns 401 as before.
  - AppDelegate calls setNotificationCategories with LOG_BOTTLE 'Log my bottle' and LOG_8 'Log 8 oz', both .foreground. The delegate is untouched.
  - lib/native.ts maps actionId to /quick?oz=bottle or /quick?oz=8.
  - The xcodebuild simulator build SUCCEEDED; the app was installed and launched on the booted iPhone 18 Pro.
  - NOT verified: the long-press actions. simctl push fails with 'Source is not authorized' until someone taps Allow on the in-app notification prompt in the Simulator, which needs manual UI. The payload file is /tmp/overnight/builder/refill.apns.
- 2026-12-29 05:40 verifier: build-level checks PASS. The 05:06 regression build has Info.plist UIApplicationShortcutItems (Log my bottle / Log 8 oz / Ask coach), and Metadata.appintents lists LogBottleIntent, LogWaterIntent and "Log my bottle in ${applicationName}"; my build installs and launches on the simulator. The interactive ACs (icon long-press, Shortcuts app, notification long-press actions) need manual Simulator UI or a device. simctl push still fails with "Source is not authorized" because nobody has tapped Allow in the Simulator, and simctl privacy has no notifications service. Kept in review and listed under Needs Jack for a device check. Not a regression.
