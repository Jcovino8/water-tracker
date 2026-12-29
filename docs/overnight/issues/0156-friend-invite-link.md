status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/social/page.tsx (empty state ~159, add sheet, the ?join= handling ~50 to mirror), lib/tally.ts (friend search/request), login/get-started next-param handling (whatever ?join= already uses)

## Problem
A new user's only way to get a friend into Fathom is "Search for friends by name" (empty state, f2_social.png). That only works if the friend already has an account and the user knows their exact name or username. For a new user that's almost never true, so Crew stays empty. Strava, Duolingo and Apple Fitness all lead the social cold start with a share-a-link invite. Groups already have this (the `?join=CODE` link, 0118-era group_invites_url). Friends don't.

## Spec
1. **Link format:** `{origin}/social?add={username}` (your own username only, which is already public to anyone who searches it).
2. **Empty state** (Friends tab, no friends): keep the copy title. Body becomes `Send a link to race a friend every day. Already on Fathom? Search by name.` Primary button: `Invite a friend` opens the native share sheet (navigator.share; on iOS Capacitor use the Share plugin if it's already installed, otherwise navigator.share) with:
   - text: `Race me on Fathom. Tap to add me: {link}`
   - Fallback when share isn't available: copy to clipboard plus toast `Invite link copied`.
   Secondary text button below it: `Search by name`, which opens the existing add sheet.
3. The **Add friend sheet** (the + button) gets the same `Invite a friend` row at the top, above the search field.
4. **Receiving:** on /social, read `add` like `join`: normalize to `[a-z0-9_]{3,30}`. If it's the viewer's own username, ignore it. Otherwise open the add sheet with that username pre-searched, the matching person shown as a row, and the button `Add {display_name}`. One tap sends the request through the existing friend-request RPC. Clear the param from the URL afterwards (router.replace).
   - Already friends: the row shows `Already friends`, disabled.
   - Request already pending: `Request sent`, disabled.
   - No match or blocked either way: `We couldn't find that person. Ask them for a new link.` (don't reveal blocks).
5. **Logged out or new:** the link must survive login and signup. Reuse whatever ?join= does (a next param or sessionStorage). If ?join= doesn't survive signup today, store `fathom:pendingAdd` in localStorage before redirecting and consume it on the first /social or Home visit after onboarding. The add sheet opens on the Crew tab.
6. No exclamation points or emojis in the share text. Don't add any new outbound service.

## States
- Loading the pre-search: a skeleton row in the sheet.
- Error: `Couldn't load that invite. Try the link again.`
- Rate limiting: the existing friend-request limits apply, unchanged.

## Acceptance criteria
- qa-A taps Invite a friend, and the clipboard or share text contains `/social?add=<qa-A username>`.
- qa-B, logged in, opens the link: the add sheet shows qa-A, and one tap sends the request. qa-A sees the incoming request (Friends · 1). Shots of both.
- qa-C, logged out, opens the link, signs up and confirms, and lands with the add sheet for qa-A.
- Opening your own link does nothing. A bad username shows the not-found copy.
- Don't run this on the demo account or its friends. Delete all qa accounts afterwards.

## Notes log
- 2026-12-29 03:32 design_scout: filed from a fresh qa-design_scout-2 Crew walkthrough (social cold start).
- 2026-12-29 03:33 design_scout: review shots pass, design accepts.
- 2026-12-29 03:37 EST verifier: DONE (v0156.mjs and v0156b.mjs, fresh profiles). Logged out, /social?add=qaverifier611 goes to /get-started and stores fathom:pendingAdd {u:qaverifier611}. After logging in as qa6 it lands on /social with the Add Friends sheet: 'QA Verifier @qaverifier611 · invited you' and 'Add QA'. Tapping it shows 'Request sent', and SQL has a pending qa6 to qa1 friendship (deleted after). A bad username shows 'We couldn't find that person. Ask them for a new link.' The own link (qaverifier695) opens no sheet and no error. Invite a friend calls navigator.share with 'Race me on Fathom. Tap to add me: <origin>/social?add=qaverifier695' (the clipboard plus 'Invite link copied' fallback is used when share is unavailable). No console errors.
