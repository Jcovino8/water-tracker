status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/profile/page.tsx (Hydration list ~116), new components/faster-log-sheet.tsx, app/(app)/page.tsx (pickCards feed, optional card); read only: ios/App/App/LogWaterIntent.swift, ios/App/FathomWidget/FathomWidget.swift

## Problem
The iOS app already ships three ways to log without opening Fathom:
- A widget, "Today" (Home Screen small, plus Lock Screen circular and rectangular).
- Siri / App Shortcuts: "Log my bottle in Fathom" and "Log water in Fathom" (FathomShortcuts).
- The same "Log my bottle" shortcut, which can go on the Action Button or Back Tap.
Nothing in the app tells anyone about them: `rg -i "widget|siri|back tap|action button"` across app/ and components/ finds no user-facing copy. For someone who drinks from a bottle without a tag, the fastest path is "unlock, open the app, tap +25". These features cut that to zero or one step, which matches the owner's fewest-taps rule and WaterMinder's and Apple's glanceable widget pattern. They only help if people know they exist.

## Spec
Native only (`isNative()`). On the web, nothing here renders.

1. Profile row (Hydration list, right after "Fathom tag"):
   `ListRow icon="bolt"` (or the closest existing icon), title `Faster ways to log`, detail `Widget, Siri and Back Tap`. Tapping it opens the sheet.
2. Sheet `Faster ways to log` (existing Sheet component), with three sections. Each has a Moji, a bold one-line title and 1-2 lines of steps (text-[0.875rem] text-ink-2):
   - `Lock Screen widget`: `Touch and hold your Lock Screen, tap Customize, then Lock Screen. Tap the widget area and choose Fathom.`
   - `Ask Siri`: `Say "Log my bottle in Fathom." Siri logs your everyday bottle without opening the app.`
   - `Action Button or Back Tap`: `In Settings, open Action Button and choose Shortcut, then Fathom, Log my bottle. On other iPhones, use Settings › Accessibility › Touch › Back Tap.`
   - Footer (text-[0.8125rem] text-ink-3): `Every log from these shows up in Fathom right away, and you can undo it from Activity.`
   Make sure the Moji glyphs exist (tap, sparkle, bolt). Don't add new art.
3. One-time Home feed card (`fasterLog`), native only, when all of these are true:
   - The account is at least 3 days past first_day (the habit exists), and the user has 5 or more manual entries (they're tapping in the app).
   - They have no NFC tag (a tag already covers logging), and it hasn't been dismissed (localStorage `fathom.fasterlog.dismissed`).
   - Card copy: title `Log without opening Fathom`, body `Add the widget or ask Siri to log your bottle.` Buttons [Show me] (opens the sheet) and an x to dismiss.
   - Priority: last in the feed, after creatine. It counts as a promo, so the "never two promos in a row" rule applies.
4. Analytics: `track("faster_log", { from: "profile" | "card", action: "open" | "dismiss" })`.

States: the web shows neither the row nor the card. If the sheet fails to open, nothing happens (it's static content, so there's nothing to load).

## Acceptance criteria
1. In the native shell (or with isNative forced in dev), Profile shows the "Faster ways to log" row and the sheet opens with the three sections and exact copy. Take a shot at 430x932 and at 130% Dynamic Type; the sheet scrolls and nothing clips.
2. On the web, the row and card never render.
3. The card shows for a qa account that's 3+ days in, has 5+ manual logs and no tag. Dismiss hides it permanently. An account with a tag never sees it.
4. The demo account (which has a tag) never sees the card.
5. No emojis and no exclamation points.

## Notes log
- 2026-12-29 05:15 design_scout: filed. When the device and an iPhone are available, verify the Action Button path text against iOS 18 (Settings › Action Button › Shortcut › choose app shortcut). If App Shortcuts don't show up directly in Back Tap, change that line to: `Open Shortcuts, add Fathom's Log my bottle as a shortcut, then pick it in Settings › Accessibility › Touch › Back Tap.`
claimed: builder
note: builder - built components/faster-log.tsx (sheet + fasterLog promo card, last in feed), Profile row after Fathom tag (native only), track faster_log. COPY DEVIATION for accuracy: LogBottleIntent/LogWaterIntent have openAppWhenRun = true and log via /quick, the small Home Screen widget logs on tap (fathom://quick?oz=bottle), Lock Screen widgets only open the app (fathom://open). So the card title is 'Log your bottle in one step' (not 'without opening Fathom'), section 1 is 'Home Screen widget' (tap to log, Lock Screen version for at a glance), Siri line is 'Fathom opens with your everyday bottle already logged.' Verified with isNative forced (/tmp/overnight/builder/nativepre.js) on qa1 (backdated a manual entry to local_day 12-26, answered creatine No so the promo rule frees the slot): card shows, Show me opens the sheet, dismiss persists; web shows neither; demo (tag) no card. Shots /tmp/overnight/builder/shots/b189card_.png, b189sheet_profile.png, b189big_profile.png (130%, fits)
- 2026-12-29 05:15 verifier: DONE (147cc03). Native forced with the builder's nativepre.js. Profile shows the "Faster ways to log · Widget, Siri and Back Tap" row, and the sheet has three sections (Home Screen widget / Ask Siri / Action Button or Back Tap) plus the Activity footer. At 430x932 nothing clips and the sheet fits without scrolling. The builder's b189big shot covers 130% (AC1). The copy matches the iOS code: systemSmall widgetURL is fathom://quick?oz=bottle, accessory widgets open the app, the AppShortcut phrase is "Log my bottle in \(.applicationName)", and the intents use openAppWhenRun. Web (no PRE): Profile row count 0 and no Home card (AC2). qa1 (day 3, 8 manual logs, 0 tags and 0 nfc entries): at first the 2-card feed budget was full (first-week checklist plus coach insight), which is correct budget behavior. After hiding the checklist, "Log your bottle in one step · Show me" renders. Dismissing it and reloading shows 0 (AC3). Demo (has a tag) native Home: no card (AC4). No emojis (Moji SVGs) and no ! (AC5). Note: the WidgetBridge "not implemented on web" pageerror only comes from forcing native in a browser.
