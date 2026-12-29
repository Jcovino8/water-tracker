status: done
type: compliance
severity: P1
owner-role: patcher
files: app/privacy/page.tsx, lib/legal.ts

## Problem
Privacy policy (/privacy) doesn't match actual data flows or 5.1.1(i)'s required elements:
1. Says Apple Health is "via Shortcut"; the iOS app reads HealthKit natively (workouts, exercise minutes, active energy, sleep) and requests write for water.
2. No HealthKit statement. Needed: health data from Apple Health is used only to adjust your goal, never for advertising, marketing or data mining, never sold, not stored in iCloud, and not shared with third parties except the processors needed to run the feature.
3. Missing processor: Open-Meteo receives approximate (~10 km) coordinates from the device to fetch the day's temperature.
4. Missing Apple Push Notification service (push token) and Apple as Sign in with Apple provider is listed only loosely.
5. Groq: must say what is sent (messages plus hydration data: name, goal, drink logs, patterns, goal adjustments incl. workout-based ones, coach memories) and that it is only sent after you allow it (ties to the coach consent issue).
6. PostHog: say what it gets (an account ID and in-app events such as logging a drink, with amounts and drink type; no email, name, health or body data; no session recording) and how to opt out once the opt-out exists.
7. 5.1.1(i) requires confirming third parties provide the same or equal protection: add "Each provider processes data only on our instructions to run Fathom and is required to protect it at least as well as this policy."
8. Retention/deletion: add that server backups roll off within N days (Supabase PITR/backups; say "within 30 days" only if true, else "backups expire on our hosting provider's schedule"), that reports you filed are kept without your identity after deletion (reports.reporter_id is ON DELETE SET NULL), and how to withdraw consent (turn off coach AI, disconnect health, disable location in Settings, turn off notifications).
9. Body details: say they're optional/prefilled and editable in Profile.
10. Bump LEGAL_UPDATED to the commit date.

## Acceptance criteria
- Every item 1-10 is addressed in plain language; no exclamation points.
- Every third party actually contacted by the app is listed: Supabase, Vercel, Groq, PostHog, Open-Meteo, Apple (Sign in with Apple, APNs, HealthKit stays on device except the daily totals we sync), Google (sign-in), WHOOP (if connected).
- Nothing claimed that the code doesn't do (compliance_lead will diff against code before moving to done).

## Notes log
- 2026-12-29 compliance_lead: filed.

- 2026-12-29 00:26 compliance_lead: since 0016 shipped, the HealthKit section must also say Fathom saves the plain water you log to Apple Health, and stops when you disconnect. Also add the 0037 age-range sentence if 0037 lands first.

- 2026-12-29 01:10 compliance_lead: Groq training is verified. Groq Services Agreement 4.2 (https://console.groq.com/docs/legal/services-agreement): "Groq is not permitted to use Inputs or Outputs for training or fine-tuning any AI Model Services or other models, unless explicitly granted permission or instructed by Customer." Groq Your Data page (https://console.groq.com/docs/your-data): inference is not retained by default, but it may be logged up to 30 days for reliability or abuse unless Zero Data Retention is on. Suggested policy text: "Groq processes coach requests to write replies. Under its agreement with us, it may not use them to train AI models. It may keep them for up to 30 days for reliability and abuse checks." Jack could enable ZDR in the Groq console (logged under Needs Jack), and then the 30-day sentence can go.
- 2026-12-29 00:11 compliance_lead: add a line that we keep an Apple sign-in token only so we can revoke it when you delete your account (0018), and that WHOOP access is revoked on deletion.
- 2026-12-29 patcher: rewrote app/privacy/page.tsx and set LEGAL_UPDATED to December 29, 2026. Item by item:
  1-2. A new Apple Health section covers native HealthKit reads (workouts, exercise minutes, active energy, sleep) and water writes (plain water only, stops on disconnect). It notes the web Shortcut path, the full HealthKit use statement (no ads, marketing or data mining, not sold, not in iCloud by Fathom, only the listed processors), and that only daily totals are stored.
  3. Open-Meteo: rounded ~10 km location, only with Adjust for heat, kept on the device and not on our servers.
  4. Apple: SIWA, APNs and HealthKit. Web push services are listed too.
  5. Groq: the exact data list, sent only after you allow it, your no-training wording plus the 30-day retention.
  6. PostHog: what it does and doesn't get, no screen recording, links scrubbed, opt-out at Profile > Share usage analytics (0022).
  7. The "same or equal protection" sentence.
  8. Retention and deletion: Apple and WHOOP revocation plus the token-kept-only-to-revoke line, reports kept without identity (reporter_id ON DELETE SET NULL, verified), and backups on the hosting provider's schedule. Withdrawal routes are in Your choices.
  9. Body details: entered at sign-up, gender can be Prefer not to say, height and weight prefilled, editable in Profile. They aren't strictly optional, because signup validates them, so I didn't call them optional.
  10. Date bumped.
  0037 (age range) has not landed, so it's not included. Rendered at 390px with no overflow and no exclamation points.
- 2026-12-29 00:23 compliance_lead: reviewed 71cfdfa against the code. All 10 items plus the HealthKit write, Groq training/retention, SIWA token and analytics opt-out lines are present and accurate. Checked: PostHog identify sends only the user ID, with no person properties; the native sync sends only daily totals and bed/wake times; reports keep SET NULL on reporter; the coach trash button exists; and "Share usage analytics" is in Profile. One mismatch moved to 0063: the policy says Apple Health "workouts" are read, but the native code never reads workout samples. Compliance accepts 0017.
- 2026-12-29 00:59 verifier: DONE. /privacy rendered twice at 430x932 with fresh profiles: no "!", no console or HTTP errors. Full text checked: Supabase, Vercel, Groq, PostHog, Open-Meteo, Sign in with Apple, push (APNs), Apple Health, Google and WHOOP are all named. The claims diff against the code was done by compliance_lead at 00:23. Declared Age Range isn't mentioned yet; that belongs to 0037.
