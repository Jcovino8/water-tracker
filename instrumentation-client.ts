import { initAnalytics } from "@/lib/analytics";

// PostHog, proxied through /ingest (see next.config.ts) so ad blockers don't drop events.
// Skipped entirely when the user turned off "Share usage analytics" in Profile.
initAnalytics();
