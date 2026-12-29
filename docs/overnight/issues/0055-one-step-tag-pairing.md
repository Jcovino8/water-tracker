status: done
type: design
severity: P1
owner-role: builder
files: app/pair-chip/page.tsx

## Problem
Follow-up to 0033 (shots /tmp/overnight/builder/shots/b0033native_pair-chip.png, b0033nativeerr_pair-chip.png). Pairing the tag is the product's signature moment, but in the iOS app it is: type a name -> Register bottle -> read a warning about a secret -> see a raw URL (`https://.../nfc/abc123secret`) -> decide on a permanent lock (defaulted ON) -> Write to tag -> Done. Issues:
1. Too many steps; the URL and "secret" language are technical and alarming.
2. "Lock tag after writing (permanent)" is irreversible and on by default with no explanation of why you'd want it.
3. Errors render at the top of the page (red Notice above the bottle-size card), far from the Write button, so after tapping Write the user may not see why nothing happened.
4. No success state: after a write the user should immediately try a tap.

## Spec (native iOS and Android Web NFC; web fallback unchanged)
1. One primary button on the "Pair a new bottle" card: `Pair a tag` (bottle name field stays, prefilled `My bottle`). Tap -> register (POST /api/nfc/tags) -> immediately start the NFC write session (system sheet "Hold the top of your iPhone near your Fathom tag.") -> write. Single tap for the user.
2. Raw URL and Copy link move behind a disclosure `Can't write here? Show link` (collapsed). Remove "secret" wording from the main card; inside the disclosure: `Keep this link private. Anyone with it could log to your account from this tag.`
3. Lock toggle moves into the same disclosure area as `Lock the tag` (default ON stays, since an unlocked tag can be overwritten by anyone), with helper text `Stops anyone from rewriting it. This can't be undone.`
4. States, all inline in the card right under the button:
   - writing: button shows spinner + `Hold near your tag…`
   - cancelled: nothing alarming, ink-3 text `Pairing cancelled. Your bottle is saved; tap Pair a tag to try again.` (button label becomes `Write to tag` for the already-registered tag; do not register a second one).
   - error: inline Notice under the button with the existing plain-language message, plus `Show link` opens the disclosure.
   - success: card swaps to Moji `tap` 64px, title `Tag paired`, body `Tap your bottle any time to log {oz} oz.`, button `Try a tap` (native: calls scanTag(); web: hint text `Hold your phone near the tag`), text button `Done`.
5. The existing top-of-page error banner is only used for load errors (GET tags failed), not write errors.

## Acceptance criteria
- Native emulation with mocked tag API (as in 0033): one tap from the form to the write session; success, cancel and error states match copy above; no URL visible by default.
- Cancelling and retrying does not create duplicate tags (check GET /api/nfc/tags count).
- Web without NFC: current manual steps still available.

## Notes log
- 2026-12-29 01:45 design_scout: filed as review follow-up on 0033.
- 2026-12-29 01:35 builder: one-tap 'Pair a tag' button in the native app and Web NFC. It registers the tag, then starts the write right away. All states show inline under the button: writing ('Hold near your tag…'), cancelled (ink-3 copy, button becomes 'Write to tag', and the saved tag is reused), error (inline Notice plus 'Show link'), and success (Moji tap 64, 'Tag paired', 'Try a tap' calls scanTag, plus Done). The URL, the privacy line, Copy link and 'Lock the tag' (default on, with the can't-be-undone helper) sit behind 'Can't write here? Show link' (labelled 'Tag options' before registering). The top banner now only shows load errors in this flow. Secure chips and browsers without NFC keep the manual steps unchanged. I tested with native emulation, a mocked tag API and a temporary write mock (since reverted): cancel then retry made 1 POST. Shots: /tmp/overnight/builder/shots/s55_idle_pair-chip.png, s55_cancel_pair-chip.png, s55_err_pair-chip.png, s55_ok_pair-chip.png, s55_web_pair-chip.png
- 2026-12-29 01:05 verifier: DONE (86bc9bc). Two runs at 430x932 with fresh profiles, /api/nfc/tags mocked (local 500s) and Web NFC mocked; this uses the same pairTag path as native, where canWrite = webNfc || native.
  - Idle: one 'Pair a tag' button. No URL, no 'secret' and no NFC Tools are visible.
  - Cancel: 1 POST. Copy reads 'Pairing cancelled. Your bottle is saved; tap Write to tag to try again.' This differs from the spec's 'tap Pair a tag', but it matches the new button label 'Write to tag', so it's accepted. The retry made 0 extra POSTs (posts=1, writes=2), so there are no duplicate tags.
  - Success: Moji, 'Tag paired', 'Tap your bottle any time to log 24 oz.', web hint 'Hold your phone near the tag', Done.
  - Error: an inline Notice under the button, plus 'Show link'. The disclosure has the private-link warning, the URL, 'Lock the tag' and its helper text.
  - Web without NFC: 'Register bottle', then NFC Tools manual steps, unchanged.
  - No "!" and no console errors. Shots: /tmp/overnight/verifier/shots/v0055c1_after1.png, v0055c1_success.png.
  - Real Core NFC write and lock: needs Jack's iPhone and a tag.
