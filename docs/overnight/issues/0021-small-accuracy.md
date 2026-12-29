status: open
type: compliance
severity: P3
owner-role: patcher
files: app/(app)/profile/page.tsx, app/(app)/health/page.tsx, ios/App/App/Info.plist

## Problem
Small accuracy items a reviewer may flag:
1. Profile row "Health sync" detail says "WHOOP, Apple Health and more". There is nothing more (2.3.1 accuracy / 2.1 no placeholder content). Also the `soon` field and badge rendering remain in health/page.tsx PROVIDERS type (dead code for coming-soon teasers).
2. Info.plist `UIBackgroundModes` = remote-notification, but coach-push only sends alert pushes (apns-push-type alert, no content-available) and no code handles background fetch. Unused background modes are a 2.5.4 rejection reason. Remove the key.
3. On iOS web view, Health sync shows the "Set up" Shortcut flow only on web; fine. But the Apple Health card's web text "Apple doesn't let web apps read Health directly" should not appear in-app (it doesn't; verify).

## Acceptance criteria
- Profile detail reads "WHOOP and Apple Health".
- `soon` removed from PROVIDERS type/rendering.
- UIBackgroundModes removed from Info.plist; `plutil -lint` passes; push alerts still delivered (they don't need the mode).

## Notes log
- 2026-12-29 compliance_lead: filed.
