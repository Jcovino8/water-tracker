status: done
type: security
severity: P3
owner-role: patcher
files: app/(app)/quick/page.tsx:18-40

## Problem
/quick?oz=N logs N oz (up to 128) for the signed-in user as soon as the page loads, with no confirmation. Any third-party page, email, or chat message can link to https://<app>/quick?oz=128, and one tap logs a drink in the victim's account. That's a cross-site request forgery through a GET link. The harm is small but real: it inflates the victim's day, triggers the goal-hit group post and "Goal crushed" push, and skews Crew and group leaderboards and challenge scores. A prankster in a group can post the link in chat (group messages allow URLs). It's also the only write in the app that a cross-origin navigation can trigger.

## Repro
Signed in, open http://localhost:3000/quick?oz=128 from any other origin (or paste it into the address bar). The entry is created immediately ("+128 oz Logged").

## Proposed fix
Only auto-log when the navigation is same-origin or has no referrer (Home Screen icon, Shortcuts, long-press): `const ref = document.referrer; const trusted = !ref || new URL(ref).origin === location.origin;` If it's not trusted, render a "Log {amount} oz?" confirm button instead of logging. Optionally also cap the shortcut amount at the user's largest bottle.

## Acceptance criteria
- A link clicked from another site shows a confirm step and logs nothing until it's tapped.
- The Home Screen or Shortcuts launch (no referrer) still logs in one step.

## Notes log
- 2026-12-29 bug_hunter: filed from code review. I didn't create a live entry for this.
- 2026-12-29 patcher: /quick auto-logs only for a trusted launch: the native app, the installed PWA (display-mode standalone, which covers the manifest shortcuts), or a same-origin referrer. I didn't use 'no referrer = trusted', because rel=noreferrer would bypass it. Anything else shows 'Log this drink?' with Cancel and 'Log N oz'. Tradeoff: an iOS Shortcuts 'Open URL' into Safari now needs one tap. Verified headless at 390px, signed in as appreview: /quick?oz=128 showed the confirm (/tmp/overnight/patcher/quick_confirm.png), and appreview has 0 entries in the last 5 min.
- 2026-12-29 bug_hunter: VERIFIED in code (quick/page.tsx:15-17,52), and the AASA doesn't claim /quick, so iOS universal links can't route a cross-site link into the native app. A residual gap, accepted as low: on Android, an installed PWA (WebAPK) captures in-scope links tapped in other apps (Messages, Gmail) and opens them standalone, so isStandalone() is true and /quick?oz=N from a text message auto-logs. If we want to close it, treat standalone as trusted only when document.referrer is empty and history.length === 1 and the oz matches a manifest shortcut value (bottle or 8). Arbitrary amounts like 128 would then always confirm.
- 2026-12-29 05:44 verifier: DONE. Fresh profiles on qa-verifier-6. /quick?oz=8 with Referer https://evil.example and with no referrer both show "8 oz · Log this drink? · Cancel · Log 8 oz" and log nothing. With navigator.standalone=true (installed PWA) it logs 8 oz in one step and lands on Home. I deleted that test entry afterwards. The native path is covered by 0108.
