import posthog from "posthog-js";

// Product analytics (PostHog), initialized in instrumentation-client.ts.
// We send the Supabase user id only: no email, name or health values beyond ounces and drink type.

export type AnalyticsEvent =
  | "intro_started" | "intro_skipped" | "intro_completed" | "onboarding_started" | "onboarding_completed"
  | "signed_up" | "logged_in"
  | "tag_paired"
  | "water_logged" | "entry_amount_edited" | "goal_hit"
  | "bottle_added" | "primary_bottle_switched"
  | "group_created" | "group_joined" | "group_invite_sent"
  | "friend_request_sent" | "friend_request_accepted"
  | "coach_message_sent" | "coach_log_edited" | "notifications_enabled" | "push_resynced"
  | "health_connect_started" | "level_up";

// Query keys that are safe to keep in analytics URLs. Everything else (auth codes,
// tokens, picc_data/cmac, join codes, next=...) is dropped, along with #fragments.
const SAFE_QUERY_KEYS = new Set(["tab", "fill", "mode", "via", "connected"]);
const URL_PROP = /url|pathname|referrer|href/i;

/** Strips secrets from a URL or path: masks /nfc/<token> and /groups/<id>, drops unsafe query keys and the hash. */
export function scrubUrl(value: string): string {
  if (!value || value === "$direct") return value;
  const isPath = value.startsWith("/");
  let u: URL;
  try { u = new URL(value, "https://x.invalid"); } catch { return value.split(/[?#]/)[0]; }
  const path = u.pathname
    .replace(/^\/nfc\/[^/]+/, "/nfc/:token")
    .replace(/^\/groups\/[^/]+/, "/groups/:id");
  const kept = [...u.searchParams].filter(([k]) => SAFE_QUERY_KEYS.has(k));
  const query = kept.length ? "?" + new URLSearchParams(kept).toString() : "";
  return isPath ? path + query : `${u.protocol}//${u.host}${path}${query}`;
}

function scrubProps(props: Record<string, unknown> | undefined) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) if (typeof v === "string" && URL_PROP.test(k)) props[k] = scrubUrl(v);
}

/** PostHog before_send hook: scrubs every URL-like property, including person $set/$set_once. */
export function scrubEvent<T extends { properties?: Record<string, unknown>; $set?: Record<string, unknown>; $set_once?: Record<string, unknown> }>(event: T | null): T | null {
  if (!event) return event;
  try {
    scrubProps(event.properties);
    scrubProps(event.$set);
    scrubProps(event.$set_once);
    scrubProps(event.properties?.$set as Record<string, unknown> | undefined);
    scrubProps(event.properties?.$set_once as Record<string, unknown> | undefined);
  } catch { /* never block analytics on a scrub error */ }
  return event;
}

const ready = () => typeof window !== "undefined" && posthog.__loaded;

export function track(event: AnalyticsEvent, props?: Record<string, string | number | boolean | null | undefined>) {
  try { if (ready()) posthog.capture(event, props); } catch { /* never break the app for analytics */ }
}

export function identify(userId: string) {
  try { if (ready() && posthog.get_distinct_id() !== userId) posthog.identify(userId); } catch { /* ignore */ }
}

export function resetAnalytics() {
  try { if (ready()) posthog.reset(); } catch { /* ignore */ }
}
