# App Store submission checklist

Native app: `ios/` (Capacitor 9). Bundle ID `com.fathom.hydration`, iPhone only, portrait.
Build: `CAP_SERVER_URL= node node_modules/@capacitor/cli/bin/capacitor sync ios`, then open `ios/App/App.xcodeproj` in Xcode, pick your team, Product → Archive.

## Common rejection reasons: status

| # | Issue | Status |
|---|-------|--------|
| 1 | Stripe/external checkout | Not applicable. No payments in the app. |
| 2 | Missing Sign in with Apple | Native Sign in with Apple sheet. Google only shows when Apple is enabled too (guideline 4.8). Needs Supabase setup below. |
| 3 | Account deletion | Profile → Delete account (type DELETE). Deletes the auth user and all data. |
| 4 | "Website in a box" (4.2) | Native features: Core NFC tag scanning, HealthKit sync, APNs push, native haptics, native Apple sign-in, Universal Links from tags, native share. |
| 5 | Demo login | `appreview@fathom.app` / `FathomReview2026`. 3 weeks of history, 3 friends, a group with chat, coach history. |
| 6 | Broken iPad UI | iPhone-only build (`TARGETED_DEVICE_FAMILY = 1`); iPad runs it in iPhone compatibility mode. |
| 7 | Screenshots don't match | `docs/app-store/screenshots/` are captured from the real app (1290×2796, 6.9"). |
| 8 | Coming-soon screens | Removed (Fitbit/Garmin teasers, "coming soon" sign-in message). |
| 9 | Report button | Report users (Crew), messages and coach replies (press and hold), and problems (Profile). Plus block, a profanity filter, and zero-tolerance Terms (guideline 1.2). |
| 10 | Restore purchases | Not applicable. No in-app purchases. |
| 11 | Paid features in screenshots | Not applicable. Everything is free. |

## Manual steps before submitting

1. Apple Developer: create App ID `com.fathom.hydration` with capabilities Sign in with Apple, HealthKit, NFC Tag Reading, Push Notifications, Associated Domains.
2. Vercel env: `APPLE_TEAM_ID=<your 10-char Team ID>` (Universal Links file at `/.well-known/apple-app-site-association`), and `NEXT_PUBLIC_SUPPORT_EMAIL=<real inbox>`.
3. Supabase → Auth → Providers → Apple: enable, Client IDs `com.fathom.hydration` (plus a Services ID for web). Google: enable with Google Cloud client ID/secret.
4. Supabase → Auth → URL configuration: add `fathom://auth/callback` to Redirect URLs.
5. APNs: create a .p8 key (Keys → Apple Push Notifications service), then insert into `app_secrets`: `apns_key_p8`, `apns_key_id`, `apns_team_id`, `apns_env` = `production`.
6. Entitlements: change `aps-environment` to `production` in `ios/App/App/App.entitlements` for the release build (Xcode does this automatically on archive with automatic signing).
7. App Store Connect: privacy nutrition labels (see Privacy Policy: contact info, health & fitness, user content, identifiers, usage data; none used for tracking), age rating, Privacy Policy URL `/privacy`, Support URL `/support`.
8. Xcode: set the Development Team on the App target (none is set in the project). The app ships `App/PrivacyInfo.xcprivacy` (declares UserDefaults, reason CA92.1, used by the Sign in with Apple plugin); update it if you add SDKs that use required-reason APIs.
9. Check after deploying: `https://water-tracker-blush.vercel.app/.well-known/apple-app-site-association` must show your real Team ID, not `TEAMID` (it showed `TEAMID` on Dec 28, 2026, so Universal Links and password AutoFill won't work yet).

## Review notes (paste into App Review Information)

> Fathom tracks water intake. Users tap an NFC tag on their bottle to log a drink; the app reads the tag with Core NFC (tap the tag icon on the Today screen) or opens via Universal Link when the tag is tapped from the lock screen. A physical tag isn't required to review: the +24 oz and +8 oz buttons log the same way.
>
> Demo account: appreview@fathom.app / FathomReview2026 (preloaded with three weeks of history, friends, a group chat and coach history).
>
> Native features: HealthKit (Profile → Health sync → Connect Apple Health) adjusts the daily goal for workouts and sleep; push notifications for reminders and friend nudges (Profile → Coach → Reminders); Sign in with Apple.
>
> User-generated content: users can report people (Crew → tap a person → Report), report messages and AI coach replies (press and hold), and block users. Objectionable words are filtered automatically. Terms of Use include a zero-tolerance policy and reports are reviewed within 24 hours.
>
> Account deletion: Profile → Delete account.
