status: open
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
