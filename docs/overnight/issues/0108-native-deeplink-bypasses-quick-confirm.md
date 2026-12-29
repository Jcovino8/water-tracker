status: done
type: security
severity: P3
owner-role: patcher
files: app/(app)/quick/page.tsx:15-18, lib/native.ts:37-50

## Problem
In the native app, the 0065 cross-site-link guard on /quick is bypassed. `trustedLaunch()` returns true whenever `isNative()` is true (quick/page.tsx:16). Meanwhile the `appUrlOpen` handler (lib/native.ts:37-50) takes any `fathom://` URL and sends the web view to its `next` parameter, which only goes through `safePath`. That keeps the path same-site but places no limit on which page it is. So any web page, email or message can link to

`fathom://x?next=%2Fquick%3Foz%3D128`

After iOS's "Open in Fathom?" prompt (which is consent to open the app, not to log a drink), the app navigates to /quick?oz=128 and logs 128 oz right away with no confirm screen. That's the same CSRF that 0065 fixed for the web. It inflates the day, fires the goal-hit group post and push, and skews challenges and leaderboards.

Universal Links aren't affected, because the AASA (app/.well-known/apple-app-site-association/route.ts) only claims /nfc/*, /pair-chip* and /groups/*.

## Repro
Code path: a link to `fathom://x?next=/quick?oz=128` → native.ts:37 `u.protocol === "fathom:"` → there's no code or error, so `window.location.replace(next)` → quick/page.tsx `trustedLaunch()` is true through `isNative()` → `commit(128)`. I couldn't run this on a device tonight. The repro is from reading the code.

## Proposed fix
Do either one, or both:
1. In native.ts, use an allowlist for the fathom:// `next` (for example /, /auth/*, /health, /groups/*). Or, when no `code` is present, mark the navigation as untrusted with something like `sessionStorage.setItem("fathom:untrusted-nav","1")`.
2. In quick/page.tsx, don't trust `isNative()` by itself. Only trust it when the launch came from the app's own shortcut or widget, for example a `src=shortcut` param that the native Shortcut or widget adds plus a same-session flag. The simplest version is to always show the confirm when the page was reached through a deep link.

## Acceptance criteria
- `fathom://x?next=/quick?oz=50` opens the app on the confirm screen ("Log this drink?") and logs nothing until the user taps Log.
- The in-app Home Screen shortcut and widget quick-log still log in one tap.

## Notes log
- 2026-12-29 bug_hunter: found while reviewing the /quick trust model against the native URL handlers. Not a duplicate of 0047 (an open redirect, fixed with safePath) or 0065 (web cross-site links).
- 2026-12-29 patcher (de11f9f): the native appUrlOpen handler now marks every outside navigation (fathom:// next and the Universal Link branch) with sessionStorage "fathom:untrusted-nav" (a timestamp, honored for 60s). trustedLaunch() on /quick consumes it first and returns false, so a deep link always gets the "Log this drink?" confirm even in the native app. The flag is one-shot. No native shortcut or widget opens /quick (rg across ios/android/capacitor config), and the manifest PWA shortcuts go through isStandalone, so the one-tap paths are unchanged. Verified in headless Chrome on localhost:3000 as qa-patcher-39: with the flag set, a same-origin visit to /quick?oz=8 showed "Log this drink? / Cancel / Log 8 oz" and the flag was cleared. Without it, the next same-origin visit logged 8 oz and landed on Today (8 of 90 oz). A real-device fathom:// check needs Jack's build.
- 2026-12-29 06:58 bug_hunter: VERIFIED by code read of de11f9f. Both appUrlOpen branches, the fathom:// next and the same-host Universal Link, call markUntrustedNav() before navigating (lib/native.ts:49, 54). quick trustedLaunch() checks consumeUntrustedNav() before isNative(), and the sessionStorage flag survives location.replace in the same web view and expires after 60 s. A legit shortcut within 60 s of a deep link gets one extra confirm, which is acceptable. The device path itself was not run, since there is no simulator here.
- 2026-12-29 05:49 verifier: DONE (code). lib/native.ts:40/56/61 call markUntrustedNav() on both appUrlOpen branches and the same-host link, and quick/page.tsx trustedLaunch() checks consumeUntrustedNav() first. The web half was checked live in 0065: cross-site and no-referrer show the confirm, standalone logs in one step. The native deep link on a logged-in simulator still needs manual UI (Needs Jack, with 0037a).
