import posthog from "posthog-js";

// Product analytics (PostHog). No-ops until NEXT_PUBLIC_POSTHOG_KEY is set.
// We send the Supabase user id only: no email, name or health values beyond ounces and drink type.

export type AnalyticsEvent =
  | "intro_started" | "intro_skipped" | "intro_completed"
  | "signed_up" | "logged_in"
  | "tag_paired"
  | "water_logged" | "entry_amount_edited" | "goal_hit"
  | "bottle_added" | "primary_bottle_switched"
  | "group_created" | "group_joined" | "group_invite_sent"
  | "friend_request_sent" | "friend_request_accepted"
  | "coach_message_sent" | "notifications_enabled"
  | "health_connect_started" | "level_up";

const ready = () => typeof window !== "undefined" && !!process.env.NEXT_PUBLIC_POSTHOG_KEY && posthog.__loaded;

export function track(event: AnalyticsEvent, props?: Record<string, string | number | boolean | null | undefined>) {
  try { if (ready()) posthog.capture(event, props); } catch { /* never break the app for analytics */ }
}

export function identify(userId: string) {
  try { if (ready() && posthog.get_distinct_id() !== userId) posthog.identify(userId); } catch { /* ignore */ }
}

export function resetAnalytics() {
  try { if (ready()) posthog.reset(); } catch { /* ignore */ }
}
