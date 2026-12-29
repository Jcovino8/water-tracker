status: open
type: compliance
severity: P1
owner-role: builder
files: app/pair-chip/page.tsx, lib/native.ts

## Problem
In the iOS app, `window.NDEFReader` (Web NFC) doesn't exist in WKWebView, so Profile → Fathom tag → Register bottle shows the manual steps: "Open the free NFC Tools app › Write › Add a record › URL, and paste it." Pairing a tag, the core feature in the app's pitch, therefore requires installing another app. That breaks guideline 4.2.3(i) ("Your app should work on its own without requiring installation of another app to function"). It's also a 4.2 "repackaged website" signal, because we claim Core NFC as a native feature. The secure-chip branch also shows developer text to end users ("Program this URL into your NTAG 424 DNA with SDM... Use the chip keys from scripts/nfc-derive-key.mjs"), which reads as unfinished (2.1).

## Spec
- lib/native.ts: add `writeTag(url: string, lock: boolean)`, using `@capgo/capacitor-nfc` `startScanning` (NDEF session) → on tag discovered `write({ records: [URI record] })` → optional `makeReadOnly()` → `stopScanning`. Use the alert message "Hold the top of your iPhone near your Fathom tag." Read node_modules/@capgo/capacitor-nfc/dist/esm/definitions.d.ts for the exact API (write, makeReadOnly exist).
- pair-chip: when `isNative()`, show the same "Lock tag after writing (permanent)" toggle and a "Write to tag" button that calls writeTag. Keep Web NFC for Android Chrome, and keep the NFC Tools steps only as a web fallback (not shown in the iOS app).
- Secure (NTAG 424) instructions: hide them from regular users. Show them only when `secureAvailable` and the user entered a chip UID, and rewrite them in plain language without repo paths, or hide them behind a "Advanced" disclosure.
- The NFC entitlement already includes NDEF. Writing needs no new keys, and the NFCReaderUsageDescription should become "Fathom reads and writes your bottle tag so a tap logs a drink." (update Info.plist).

## Acceptance criteria
- On an iPhone, Register bottle → Write to tag → hold tag → the success toast appears, and tapping the tag afterwards (Today → tag icon scan, or from the lock screen) logs a drink.
- The iOS app never mentions NFC Tools or any other app.
- No repo paths or chip-key jargon visible to users without the advanced disclosure.
- Web build behavior is unchanged. tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed (pass 2, NFC area).
