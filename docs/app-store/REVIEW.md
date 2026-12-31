# App Store submission checklist

Native app: `ios/` (Capacitor 9). Bundle ID `com.fathom.hydration`, iPhone only, portrait.
Build: `CAP_SERVER_URL= node node_modules/@capacitor/cli/bin/capacitor sync ios`, then open `ios/App/App.xcodeproj` in Xcode, pick your team, Product → Archive.

## Common rejection reasons: status

| # | Issue | Status |
|---|-------|--------|
| 1 | Stripe/external checkout | Not applicable. No payments in the app. |
| 2 | Missing Sign in with Apple | Native Sign in with Apple sheet. Google only shows when Apple is enabled too (guideline 4.8). Needs Supabase setup below. |
| 3 | Account deletion | Profile → Delete account (type DELETE). Deletes the auth user and all of their data, including their chat messages. Groups and challenges they created that have other members pass to the earliest-joined member (0077), so other people's shared spaces survive. |
| 4 | "Website in a box" (4.2) | Native features: Core NFC tag scanning and tag writing (pairing writes and can lock the tag in-app), HealthKit sync, APNs push with actionable reminder buttons (Log my bottle / Log 8 oz, 0041), Home Screen quick actions and Siri/Shortcuts App Intents (Log my bottle, Log water, 0037a), native haptics, native Apple sign-in, Universal Links from tags, native share. |
| 5 | Demo login | `appreview@fathom.app` / `FathomReview2026`. 3 weeks of history, 3 friends, a group with chat, coach history. |
| 6 | Broken iPad UI | iPhone-only build (`TARGETED_DEVICE_FAMILY = 1`); iPad runs it in iPhone compatibility mode. |
| 7 | Screenshots don't match | `docs/app-store/screenshots/` are captured from the real app (1290×2796, 6.9"). |
| 8 | Coming-soon screens | Removed (Fitbit/Garmin teasers, "coming soon" sign-in message). |
| 9 | Report button | Report users (Crew), messages and coach replies (press and hold), and problems (Profile). Plus block, a profanity filter, and zero-tolerance Terms (guideline 1.2). Each report pushes to the moderator, who can remove the message, clear the profile, remove a group photo or suspend the user from an in-app Moderation screen (0034). |
| 10 | Restore purchases | Not applicable. No in-app purchases. |
| 11 | Paid features in screenshots | Not applicable. Everything is free. |
| 12 | Personal data sent to third-party AI without permission (5.1.2(i)) | Done (0014, 056fa1f): the first coach open shows a "Coach uses AI" card that names Groq and lists the data. Nothing is sent until the user taps Allow. It can be turned off in Coach › Reminders, with an option to delete coach history. Server-side enforcement in coach-chat is deferred until the client ships to main. 0131 adds it behind app_secrets enforce_ai_consent, and Jack flips that after the merge. |
| 13 | HealthKit permission not used (5.1.1(iii)) | Done (0016, b038810): logged plain water is saved to Health as dietaryWater. Coffee, alcohol and other drinks are not written. |
| 14 | Privacy policy doesn't match data flows (5.1.1(i)) | Done (0017, 71cfdfa): the policy covers native HealthKit read and write, Open-Meteo, APNs, what Groq and PostHog receive, equal protection, retention and revocation, and the analytics opt-out. 0063 removed the unused HealthKit workouts read. |
| 15 | Privacy manifest vs. nutrition label | Done (0019, 220bb55): `NSPrivacyCollectedDataTypes` lists the same 12 types and purposes as the METADATA.md label. Keep them in sync. The FathomWidget extension has its own manifest (UserDefaults 1C8F.1 for the App Group, no collection; 0123). |
| 16 | Doctor reminder (1.4.1) | Done (0020): "An estimate, not medical advice... check with your doctor" appears on the sign-up goal step, Profile › Goal & schedule and Health sync, plus Terms and the coach. |
| 17 | Usage analytics consent and withdrawal (5.1.1(ii)) | Done (0022, 71cfdfa): Profile › Share usage analytics opts out, persists, and skips PostHog init. 0015 (c841a45) strips tokens, codes and IDs from analytics URLs. |
| 18 | Sign in with Apple token revocation on deletion | Code done (0018, 248ed0a): deletion revokes the Apple refresh token and WHOOP access. Apple revoke is skipped and logged until the key in manual step 10 is added. |
| 19 | Reviewer deletes the demo account | Done (0006): deletion is real. An hourly job recreates the demo login, friends and history once it has been gone 2+ hours. |
| 20 | Unused background mode (2.5.4) | Code done (0021, d030efd): `UIBackgroundModes` is removed from Info.plist because pushes are alert-only. It ships with the next native build. |
| 21 | Dead support contact (1.2, 1.5) | Blocked on the owner. support@fathomhydration.com doesn't resolve (no DNS or MX records as of Dec 29, 2026). Set `NEXT_PUBLIC_SUPPORT_EMAIL` (manual step 2). |
| 22 | App name taken | Blocked on the owner. A bare "Fathom" exists several times on the US store. See METADATA.md. |
| 23 | Asking for data Sign in with Apple already gave, or data beyond the core purpose (4.8, 5.1.1(ii), (v)) | OK (checked Dec 29). Sign in with Apple saves the name Apple returns and never asks for it again. Email sign-up asks only for name, email and password. Birthday is asked because it sizes the goal for teens and confirms the 13+ minimum. Gender has a "Prefer not to say" option, and height and weight are prefilled defaults the user can change. |
| 24 | Encouraging unsafe drinking (1.4.1) | OK. The app caps each day at 400 oz and 60 logs an hour, on inserts, edits and NFC taps (0043, 0090, 0095). Rankings, challenges, "best day" stats and level points count each day only up to that day's goal (0078, 0059, 0058, 0100, 0105). No achievement rewards going past the goal. "X oz to go" prompts only appear when the gap is at most one bottle and no more than 24 oz. The AI coach has the same rule in its prompt plus a server-side check that replaces any reply suggesting a big catch-up (0109). |

## Manual steps before submitting

1. Apple Developer: create App ID `com.fathom.hydration` with capabilities Sign in with Apple, HealthKit, NFC Tag Reading, Push Notifications, Associated Domains, Declared Age Range (0037), App Groups `group.com.fathom.hydration` (0120). Also create App ID `com.fathom.hydration.FathomWidget` with App Groups (same group) for the widget extension. Automatic signing in Xcode adds these. Otherwise device builds fail provisioning.
2. Vercel env: `APPLE_TEAM_ID=<your 10-char Team ID>` (Universal Links file at `/.well-known/apple-app-site-association`), and `NEXT_PUBLIC_SUPPORT_EMAIL=<real inbox>`.
3. Supabase → Auth → Providers → Apple: enable, Client IDs `com.fathom.hydration` (plus a Services ID for web). Google: enable with Google Cloud client ID/secret.
4. Supabase → Auth → URL configuration: add `fathom://auth/callback` to Redirect URLs.
5. APNs: create a .p8 key (Keys → Apple Push Notifications service), then insert into `app_secrets`: `apns_key_p8`, `apns_key_id`, `apns_team_id`, `apns_env` = `production`.
6. Entitlements: change `aps-environment` to `production` in `ios/App/App/App.entitlements` for the release build (Xcode does this automatically on archive with automatic signing).
7. App Store Connect: privacy nutrition labels (see Privacy Policy: contact info, health & fitness, user content, identifiers, usage data; none used for tracking), age rating, Privacy Policy URL `/privacy`, Support URL `/support`.
8. Xcode: set the Development Team on the App target (none is set in the project). The app ships `App/PrivacyInfo.xcprivacy` (declares UserDefaults, reason CA92.1, used by the Sign in with Apple plugin); update it if you add SDKs that use required-reason APIs.
9. Check after deploying: `https://water-tracker-blush.vercel.app/.well-known/apple-app-site-association` must show your real Team ID, not `TEAMID` (it showed `TEAMID` on Dec 28, 2026, so Universal Links and password AutoFill won't work yet).
10. Sign in with Apple token revocation (issue 0018): in Apple Developer → Keys, create a key with Sign in with Apple enabled for `com.fathom.hydration`. Then insert into `app_secrets`: `apple_siwa_key_p8` (the full .p8 PEM contents), `apple_siwa_key_id` (the 10-character Key ID) and `apple_team_id`. Until then, account deletion skips the Apple revoke and logs `no_key`. Check by deleting a throwaway Apple-sign-in account and looking for `apple: "revoked"` in the delete-account function logs.
11. App Store Connect → App Information → Age Ratings: answer the questionnaire as listed in METADATA.md (expected result 13+). The Shared Location and Dating and Relationships items must be answered by Jan 12, 2027.
12. Metadata: name, subtitle, keywords, description, promotional text and privacy label answers are drafted in `docs/app-store/METADATA.md`.
13. Build with Xcode 26 or later and the iOS 26 SDK. App Store Connect has required this for uploads since April 28, 2026 (developer.apple.com/support/upcoming-requirements). The deployment target of iOS 16 is fine. This Mac has Xcode 27.3.

## Review notes (paste into App Review Information)

Before pasting, delete any sentence marked [pending NNNN] if that issue isn't done yet, and remove the markers.

> Fathom tracks water intake. Users tap an NFC tag on their bottle to log a drink; the app reads the tag with Core NFC (tap Scan tag at the end of the quick-log row on Home) or opens via Universal Link when the tag is tapped from the lock screen. A physical tag isn't required to review: the +24 oz and +8 oz buttons log the same way.
>
> Demo account: appreview@fathom.app / FathomReview2026 (preloaded with three weeks of history, three friends, a group chat and a short coach conversation; history is topped up daily so the streak is current). You can test account deletion on it. Deletion is real and permanent, and the shared demo login is rebuilt automatically about two hours later. You can also create a new account from the sign-up screen.
>
> Native features: HealthKit (Profile → Health sync → Connect Apple Health) adjusts the daily goal for exercise minutes, active energy and sleep, helps choose the hydration facts on Home, shows how sleep compares after goal days, and saves the plain water you log to Health (Health app > Browse > Nutrition > Water); push notifications for reminders and friend nudges (Profile → Reminders & quiet hours); Sign in with Apple; a Home and Lock Screen widget showing today's progress; Home Screen quick actions and Siri/Shortcuts ("Log my bottle in Fathom"); and reminder notifications with Log my bottle / Log 8 oz buttons (press and hold the banner). In Coach you can also ask "Remind me at 3 PM" to schedule a one-time reminder. HealthKit data stays out of iCloud and is never used for advertising or marketing. On iOS 26, Fathom may show Apple's system sheet asking to share an age range (Declared Age Range, for Texas SB 2420). Any choice continues normally for an adult account. Only an under-13 range blocks the app.
>
> Health information: the middle box under the ring on Home (Why it matters) opens a short hydration fact. Each research fact links to its published study on PubMed and states the study's limits. When there are enough tracked nights, it can also show the user's own average sleep or recovery after days they hit their goal. That is labeled a pattern, not proof. Nothing diagnoses, treats or predicts a condition.
>
> User-generated content: users can report people (Crew → tap a person → Report), report messages and AI coach replies (press and hold), and block users. Objectionable words are filtered automatically. Terms of Use include a zero-tolerance policy. Each report notifies our moderator, who reviews it within 24 hours and can remove content or suspend the user in the app.
>
> AI coach (named Fathom in the app): it sends the user's messages and hydration data to an AI provider (Groq) only after the user allows it. Open it from the Fathom card on Home (Ask Fathom). The first time you'll see a "Fathom uses AI" card that names the provider and the data shared. Tap Allow and continue. You can turn it off any time in Profile → Reminders & quiet hours → Fathom AI.
>
> Account deletion: Profile → Delete account.
