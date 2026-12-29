status: done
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
- 2026-12-29 builder: implemented. lib/native.ts `writeTagNative(url, lock)`: Core NFC NDEF session (invalidateAfterFirstRead:false so blank tags surface), writes one URI record (prefix-coded), optional makeReadOnly, stops the session; returns ok / cancelled / plain-language error (locked tag, write failure, lock failure, no NFC). pair-chip: in the iOS app shows the Lock toggle + "Write to tag" (same as Android Web NFC); NFC Tools steps now only on web without Web NFC. Secure-chip UID field and setup text moved behind "Advanced" disclosures, rewritten without repo paths/jargon. Info.plist NFCReaderUsageDescription → "Fathom reads and writes your bottle tag so a tap logs a drink." Verified UI with native emulation + mocked tag API (local dev has no service key, so /api/nfc/tags 500s locally — env-only): shots /tmp/overnight/builder/shots/b0033native_pair-chip.png, b0033nativeerr_pair-chip.png (no-NFC error), b0033form_pair-chip.png. Real write needs an iPhone + tag.

- 2026-12-29 00:55 compliance_lead: reviewed 0975e81. OK: on native, pairing writes (and optionally locks) via Core NFC in an NDEF session, so the NFC Tools steps show only on the web without Web NFC. The NTAG 424 wording is now a plain "secure chip" note collapsed under Advanced, and the usage string is accurate. Follow-up for 0021 (low): with iosSessionType ndef, the TAG reader-session format entitlement looks unused. Drop it only if makeReadOnly works without it on device. Compliance accepts.
- 2026-12-29 01:05 verifier: DONE, verified together with 0055 (same flow, two runs). In the app, canWrite is true, so the NFC Tools list (the !canWrite branch) never renders. The secure chip is collapsed under Advanced, and NFCReaderUsageDescription is accurate. The web fallback is unchanged. tsc and eslint were clean at d6c3d1b. An on-device write, lock and tap needs Jack's iPhone and a tag (Needs Jack).
