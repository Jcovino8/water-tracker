import posthog from "posthog-js";

// PostHog, proxied through /ingest (see next.config.ts) so ad blockers don't drop events.
const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
if (key) {
  try {
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      defaults: "2025-05-24",          // pageviews on route changes, page leave
      person_profiles: "identified_only",
      autocapture: false,              // explicit events only
      disable_session_recording: true,
      mask_all_text: true,
      respect_dnt: true,
    });
  } catch { /* ignore */ }
}
