status: done
type: feature
severity: P2
owner-role: builder
files: ios/App (new FathomWidget extension target), ios/App/App/App.entitlements, ios/App/App (new WidgetBridgePlugin.swift), lib/native.ts, app/(app)/page.tsx

## Problem / Rationale
Every top water tracker (WaterMinder, Waterllama, Nami) has Home Screen and Lock Screen widgets. That's where hydration apps get looked at during the day, without opening anything. Fathom's whole job is "how am I doing, what's next", which is a widget-shaped answer. Today the only way to see progress is to open the app. (Research: https://splyt.fit/articles/best-water-tracking-apps, https://namitheapp.com/blog/best-water-tracker-apps)

## Spec (v1: read-only, real data, no new services)
1. Data bridge. A tiny Capacitor plugin `WidgetBridge.update({ todayOz, goalOz, streak, nextOz, nextTime, dayDone, updatedAt })` writes JSON to `UserDefaults(suiteName: "group.<bundle id>")` and calls `WidgetCenter.shared.reloadAllTimelines()`. lib/native.ts exposes `updateWidget(snapshot)` (no-op on web). Home calls it after every overview load and after every log, using the same numbers the dial shows, including the 0056 next-move line.
2. Widget extension `FathomWidget` (SwiftUI, WidgetKit):
   - systemSmall: ring (accent stroke on a soft track, lake-tinted background gradient, no photo), center Barlow-style numeral `{todayOz}` and small `of {goal} oz`, bottom line `{nextOz} oz by {time}`, `Goal hit` (good color) or `{left} oz to go`.
   - accessoryCircular (Lock Screen): Gauge with `{pct}` and a drop SF Symbol.
   - accessoryRectangular: `{todayOz} of {goal} oz` plus the next-move line.
   - Tap: `widgetURL(URL(string: "fathom://quick?oz=bottle"))` on systemSmall (the existing one-tap /quick route), and `fathom://` on the lock screen.
   - Timeline: entries at now and the next checkpoint time, policy `.after(next checkpoint or +1 h)`. If `updatedAt` is not today (local), show `0 of {goal} oz` and `Open Fathom to sync`.
3. States:
   - no data yet (never opened): `Open Fathom to start`
   - signed out (bridge cleared on sign-out): same
   - stale (>6 h): numbers plus a faint `Updated {h}h ago`
4. Copy: no emojis, no exclamation points, no goal formula.

## Owner dependency
App Groups need the group ID registered on the Apple Developer account and added to both targets' provisioning. Build everything with the entitlement, and note in the PR that the owner must enable `group.<bundle id>` in the portal. Verify in the Simulator, which doesn't need the portal for a local debug build with automatic signing. If signing blocks it, ship the plugin and the extension source behind the target and log the blocker.

## Acceptance criteria
- In the iOS Simulator, adding the small widget shows the same oz/goal as Home within a few seconds of logging in the app.
- The Lock Screen circular gauge renders.
- Tapping the small widget opens /quick and logs the bottle, the same as the existing quick action.
- Signing out shows `Open Fathom to start`.
- Screenshots: Home Screen with the widget, Lock Screen, and the stale state.

## Notes log
- 2026-12-29 02:05 design_scout: filed. Interactive log buttons in the widget (iOS 17 AppIntent) are a later v2. They need the extension to authenticate, so they're out of scope here.

builder notes (b0df666): FathomWidget app-extension target (systemSmall ring, accessoryCircular gauge, accessoryRectangular). Web Home pushes a snapshot via WidgetBridge -> App Group UserDefaults; cleared on SIGNED_OUT. Small widget taps fathom://quick?oz=bottle -> /quick confirm (0108); others fathom://open. Build OK, extension registered (pluginkit). Not verified: adding the widget on the simulator (gesture-only) and live data (native shell loads production web, needs deploy). OWNER: enable App Group group.com.fathom.hydration for com.fathom.hydration and .FathomWidget in the Apple portal. Also folded 0037a copy nits (intent description, extra Siri phrases). Shots: /tmp/overnight/builder/shots/0120-native.png, 0120_.png
- 2026-12-29 02:41 EST verifier: DONE as far as headless allows (b0df666 + 1287e6a). I reviewed all 18 renders in builder shots/w120. Small mid '48 of 90 oz / 16 oz by 2 PM' is in Barlow numerals. The empty state reads '– / Open Fathom to start' (the sign-out AC). The rect oldday shows '0 of 90 oz / Open Fathom to sync', and the rect stale state adds 'Updated 7h ago'. The circular goal shows a check. The extension build is checked in the full regression (FathomWidget.appex embedded). Not verifiable here, and left manual (STATUS Needs Jack): adding the widget on device or simulator (gesture-only), live oz matching Home (native loads the production web, needs a deploy), the tap-to-/quick flow, and the App Group in the Apple portal. P3 nits for builder, non-blocking: (1) circular-goal.png has a small grey nub at 12 o'clock where the full ring's round cap overlaps the track. (2) In the stale state the pace line '16 oz by 2 PM' is 7h old and could be past; consider hiding pace when stale.
