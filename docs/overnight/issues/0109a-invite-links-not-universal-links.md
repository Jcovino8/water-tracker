status: done
type: bug
severity: P3
owner-role: patcher
files: app/.well-known/apple-app-site-association/route.ts:8, app/(app)/groups/[id]/page.tsx:415

## Problem
Group invite links are `https://<site>/social?join=CODE` (groups/[id]/page.tsx:415), but the AASA only claims `/nfc/*`, `/pair-chip*` and `/groups/*`. On an iPhone with the Fathom app installed, tapping an invite in Messages opens Safari, not the app. Safari has a separate session, so the friend usually lands on /login or /get-started on the web. The invite flow is the main way the social features grow, and on iOS it skips the app the user already has. The friend-search share (components/friend-search.tsx:49) shares only the bare origin, with no path or username, so it's out of scope here.

## Repro
1. `curl -s https://water-tracker-blush.vercel.app/.well-known/apple-app-site-association`. The components are /nfc/*, /pair-chip* and /groups/*. There's no /social.
2. Share an invite from a group page in the native app and tap it on another device that has the app installed. It opens in Safari.

## Proposed fix
Add `{ "/": "/social", "?": { "join": "*" } }` (or just `/social*`) to the AASA components. Make sure it isn't claimed too broadly: `/quick` must stay excluded (see 0108). native.ts appUrlOpen already routes same-host Universal Links into the web view, and social/page.tsx:44 opens the join sheet from `?join=`.

## Acceptance criteria
- The AASA includes /social with ?join, and /quick is still not claimed.
- With the app installed, tapping an invite link opens the app on the prefilled Join sheet.

## Notes log
- 2026-12-29 bug_hunter: found while auditing the native deep-link surface for 0108. 0085 fixed the signed-out web path. This is the native-app path.
- 2026-12-29 ~06:50 bug_hunter: production AASA still shows appIDs TEAMID.com.fathom.hydration, so no Universal Links work until Jack sets APPLE_TEAM_ID (already a known manual step in docs/app-store/REVIEW.md:45). This fix is still needed for when that lands.

patcher (02:09): added { "/": "/social", "?": { join: "?*" } } to the AASA components. Only /social with a non-empty join param is claimed, and /quick is still unclaimed. localhost:3000/.well-known/apple-app-site-association now returns components /nfc/*, /pair-chip*, /groups/* and /social?join=?*. native.ts appUrlOpen sends same-host Universal Links into the web view, and social/page.tsx opens the prefilled Join sheet, which still needs a tap. The on-device check needs Jack's APPLE_TEAM_ID and a native build. Typecheck and lint pass.
- 2026-12-29 07:15 bug_hunter: code-verified 16685e5. The AASA adds {"/":"/social","?":{"join":"?*"}} (needs a non-empty join), and /quick is still unclaimed. The social page reads ?join= and pre-fills the Join sheet, still behind a tap. Live check waits on a deploy from main. OK to accept.
- 2026-12-29 02:41 EST verifier: DONE. AC1 was verified earlier: AASA claims /social with ?join and does not claim /quick. AC2 (universal-link open on a device) is native-manual and is listed in STATUS Needs Jack.
