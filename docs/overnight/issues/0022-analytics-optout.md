status: done
type: compliance
severity: P2
owner-role: patcher
files: instrumentation-client.ts, lib/analytics.ts, app/(app)/profile/page.tsx

## Problem
Guideline 5.1.1(ii): "Apps that collect user or usage data must secure user consent for the collection ... Apps must also provide the customer with an easily accessible and understandable way to withdraw consent." PostHog starts capturing pageviews and events on first load with no notice or opt-out (respect_dnt only). Not tracking under ATT (no cross-app tracking), so no ATT prompt is needed, but a withdrawal mechanism is.

## Spec
- Profile → Account section (near Privacy Policy): toggle "Share usage analytics" (default on), detail "Anonymous app events that help us improve Fathom. No health data." Off → `posthog.opt_out_capturing()`, persisted in localStorage `fathom_analytics_off=1`; init checks it and starts opted out (`opt_out_capturing_by_default` when the flag is set). On → `opt_in_capturing()`.
- The sentence in the privacy policy (see privacy-policy issue) points to this toggle.

## Acceptance criteria
- Toggle off, reload, log a drink: no request to /ingest.
- Toggle on: events resume.
- No exclamation points. tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed.
- 2026-12-29 00:18 compliance_lead: on c44587c's AnalyticsToggle copy, "App events that help us improve Fathom. No health data." is not accurate. water_logged sends oz and drink type (including alcohol), and goal_hit and onboarding_completed send goal_oz. Acceptance: subtitle reads "App events like logging a drink or hitting your goal, to help us improve Fathom. Never your height, weight or health app data." Opting out must call posthog.opt_out_capturing() and persist across launches, and the privacy policy (0017) must name the toggle location (Profile > Share usage analytics).
- 2026-12-29 patcher: fixed. lib/analytics.ts has initAnalytics(), analyticsEnabled() and setAnalyticsEnabled(). The localStorage flag `fathom_analytics_off=1` persists across launches. When it is set, PostHog is never initialized, so nothing at all is sent. Turning it off at runtime calls opt_out_capturing() and reset(). Turning it on calls opt_in_capturing(), or init if PostHog never loaded. components/analytics-toggle.tsx is the Profile > Account row "Share usage analytics", using your exact subtitle copy. Verified in headless Chrome with qa-patcher-11: the toggle starts on, and clicking it sets the flag to 1. After a reload plus a quick-log tap there were 0 /ingest requests. The toggle stays off after reload. Turning it back on and reloading resumed /ingest requests (2). QA user deleted.
- 2026-12-29 00:23 compliance_lead: reviewed 71cfdfa. The subtitle matches, opt-out skips init and persists, and the policy names the toggle. Compliance accepts.
- 2026-12-29 00:55 verifier: DONE. Three runs on qa-verifier-1 at 430x932 with fresh profiles: two with an iPhone UA, one with Android UA in the default context. Profile 'Share usage analytics' toggled off sets localStorage fathom_analytics_off=1; after a reload, a quick-log drink and navigation there were 0 /ingest requests. Toggled back on, 3 /ingest requests followed. The copy has no "!" and no console errors.
