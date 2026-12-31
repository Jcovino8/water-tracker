import type { PostHog } from "posthog-js";

// Product analytics (PostHog), initialized in instrumentation-client.ts. posthog-js (about 120 KB gzip) is loaded
// on demand in initAnalytics, so it isn't in the first-load bundle and opted-out users never download it (0134).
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
  | "health_connect_started" | "level_up" | "first_sip_prompt" | "reminder_ask" | "cheer_back" | "faster_log" | "benefits_opened";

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

let posthog: PostHog | null = null;
let loading: Promise<void> | null = null;
/** Calls made before posthog-js has loaded run once it's ready (capped; dropped on opt-out or reset). */
let early: ((p: PostHog) => void)[] = [];
const EARLY_MAX = 30;
const ready = () => typeof window !== "undefined" && !!posthog?.__loaded;
function whenReady(f: (p: PostHog) => void) {
  if (ready()) { f(posthog!); return; }
  if (loading && early.length < EARLY_MAX) early.push(f);
}

// Project API key is public by design (it only allows sending events).
const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || "phc_BXDYSGxQLbzQ94hgSUFhTDHiN8GPAGtszxudAqksBFc7";
/** Set when the user turns off "Share usage analytics" (App Store 5.1.1(ii) withdrawal of consent). */
const OFF_KEY = "fathom_analytics_off";

export function analyticsEnabled() {
  try { return window.localStorage.getItem(OFF_KEY) !== "1"; } catch { return true; }
}

/** Start PostHog unless the user opted out. Safe to call more than once. */
export function initAnalytics() {
  if (typeof window === "undefined" || !POSTHOG_KEY || !analyticsEnabled() || loading) return;
  loading = import("posthog-js").then(({ default: ph }) => {
    if (!analyticsEnabled()) { loading = null; early = []; return; } // opted out while it loaded
    ph.init(POSTHOG_KEY, {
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
      advanced_disable_flags: true,    // no feature flags; /flags would send raw $initial_* URLs that before_send never sees
    });
    posthog = ph;
    const queued = early; early = [];
    for (const f of queued) { try { f(ph); } catch { /* ignore */ } }
  }).catch(() => { loading = null; early = []; }); // offline or blocked: try again on the next init
}

export function setAnalyticsEnabled(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(OFF_KEY); else window.localStorage.setItem(OFF_KEY, "1");
  } catch { /* storage disabled */ }
  try {
    if (!on) { early = []; if (ready()) { posthog!.opt_out_capturing(); posthog!.reset(); } return; }
    if (ready()) posthog!.opt_in_capturing(); else initAnalytics();
  } catch { /* ignore */ }
}

export function track(event: AnalyticsEvent, props?: Record<string, string | number | boolean | null | undefined>) {
  try { whenReady((p) => p.capture(event, props)); } catch { /* never break the app for analytics */ }
}

export function identify(userId: string) {
  try { whenReady((p) => { if (p.get_distinct_id() !== userId) p.identify(userId); }); } catch { /* ignore */ }
}

export function resetAnalytics() {
  try { early = []; if (ready()) posthog!.reset(); } catch { /* ignore */ }
}
