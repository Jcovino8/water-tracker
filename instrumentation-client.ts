import posthog from "posthog-js";
import { scrubEvent } from "@/lib/analytics";

// PostHog, proxied through /ingest (see next.config.ts) so ad blockers don't drop events.
// Project API key is public by design (it only allows sending events).
export const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || "phc_BXDYSGxQLbzQ94hgSUFhTDHiN8GPAGtszxudAqksBFc7";
const key = POSTHOG_KEY;
if (key) {
  try {
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      defaults: "2025-05-24",          // pageviews on route changes, page leave
      person_profiles: "identified_only",
      autocapture: false,              // explicit events only
      disable_session_recording: true,
      disable_surveys: true,
      capture_dead_clicks: false,
      capture_performance: false,
      capture_heatmaps: false,
      mask_all_text: true,
      respect_dnt: true,
      before_send: scrubEvent,         // no tokens, auth codes or ids in URLs
    });
  } catch { /* ignore */ }
}
