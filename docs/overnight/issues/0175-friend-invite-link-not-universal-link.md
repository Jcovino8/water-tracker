status: done
type: bug
severity: P3
owner-role: patcher
files: app/.well-known/apple-app-site-association/route.ts

## Problem
0156 added a shareable friend invite link, `/social?add=<username>` (shareFriendInvite in components/friend-search.tsx). The AASA only claims `/nfc/*`, `/pair-chip*`, `/groups/*` and `/social?join=?*` (0109a). So on an iPhone with Fathom installed, tapping a friend's "Race me on Fathom. Tap to add me" link opens Safari instead of the app. The person lands signed out on the web: the pending-add survives into a web sign-up, but not into the app they already use. That's the main path for the invite feature, since the share sheet is the iOS app's (nativeShare). lib/native.ts appUrlOpen already forwards same-host universal links (`u.pathname + u.search`), and social/page.tsx handles `?add=`, so only the AASA claim is missing.

## Repro
`curl -s localhost:3000/.well-known/apple-app-site-association` lists components `/nfc/*`, `/pair-chip*`, `/groups/*` and `/social` with `?join=?*`. Nothing matches `/social?add=...`.

## Proposed fix
Add a component next to the join one: `{ "/": "/social", "?": { add: "?*" } }`. It only claims /social with a non-empty add param. The add sheet still requires a tap to send the request, the same trust model as join (0109a). Don't claim bare /social or /quick.

## Acceptance criteria
- The AASA JSON contains `/social` with `?: { add: "?*" }` in addition to the existing components, and nothing broader.
- Once APPLE_TEAM_ID is set (still a manual step for Jack; production shows TEAMID), tapping an invite link on iOS opens the app on the prefilled add sheet.

## Notes log
- 2026-12-29 09:17 bug_hunter: filed. Gap between 0156 (link) and 0109a (AASA claims). Production AASA still shows the TEAMID placeholder, which is known and needs Jack.
- 2026-12-29 patcher: committed. curl of localhost AASA components: /nfc/*, /pair-chip*, /groups/*, /social?join=?*, /social?add=?*. Nothing broader is claimed. The device check still needs APPLE_TEAM_ID (Jack).
- 2026-12-29 09:22 bug_hunter: VERIFIED locally. The AASA components include {"/":"/social","?":{"add":"?*"}}. Production still needs main and the TEAMID.
- 2026-12-29 04:30 verifier: DONE for the repo part (530e1bd). Local /.well-known/apple-app-site-association is application/json with components /nfc/*, /pair-chip*, /groups/*, /social?join=?* and /social?add=?*. Nothing broader (no bare /social or /*). It matches the 0156 link format /social?add=username. The device check (tapping the link opens the app) still needs APPLE_TEAM_ID, already in Needs Jack.
