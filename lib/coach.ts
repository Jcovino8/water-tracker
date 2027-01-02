import { track } from "@/lib/analytics";
import { isNative, registerNativePush, resyncNativePush } from "@/lib/native";
import { browserSupabase as sb } from "@/lib/supabase-browser";

export type CoachSettings = { enabled: boolean; quiet_start: string; quiet_end: string; max_per_day: number };
export type PushSupport = "supported" | "needs-install" | "unsupported";

const DEFAULTS: CoachSettings = { enabled: false, quiet_start: "21:30", quiet_end: "08:00", max_per_day: 4 };

export function pushSupport(): PushSupport {
  if (isNative()) return "supported";
  if (typeof window === "undefined") return "unsupported";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
  if (ios && !standalone) return "needs-install"; // iOS only allows push from Home Screen apps
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "supported";
}

export async function fetchCoachSettings(): Promise<CoachSettings> {
  const { data: s } = await sb.auth.getSession();
  const { data, error } = await sb.from("coach_settings").select("enabled, quiet_start, quiet_end, max_per_day").eq("user_id", s.session!.user.id).maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULTS;
  return { ...data, quiet_start: data.quiet_start.slice(0, 5), quiet_end: data.quiet_end.slice(0, 5) };
}

export async function saveCoachSettings(patch: Partial<CoachSettings>) {
  const { data: s } = await sb.auth.getSession();
  const { error } = await sb.from("coach_settings").upsert({ user_id: s.session!.user.id, ...patch, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** When the user allowed the AI coach to receive their data (App Store 5.1.2(i)), or null. */
export async function fetchAiConsent(): Promise<string | null> {
  const { data: s } = await sb.auth.getSession();
  const { data, error } = await sb.from("coach_settings").select("ai_consent_at").eq("user_id", s.session!.user.id).maybeSingle();
  if (error) throw error;
  return (data as { ai_consent_at: string | null } | null)?.ai_consent_at ?? null;
}

export async function setAiConsent(on: boolean): Promise<string | null> {
  const { data, error } = await sb.rpc("set_coach_ai_consent", { p_on: on });
  if (error) throw error;
  return (data as string | null) ?? null;
}

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Must be called directly from a tap (iOS requirement). */
export async function enableReminders() {
  if (isNative()) {
    if (!(await registerNativePush())) throw new Error("Notifications are off for Fathom. Turn them on in Settings › Notifications › Fathom.");
    track("notifications_enabled");
    return;
  }
  const support = pushSupport();
  if (support === "needs-install") throw new Error("Add Fathom to your Home Screen first, then open it from the icon.");
  if (support === "unsupported") throw new Error("This browser doesn't support notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked. Allow them for Fathom in Settings › Notifications.");
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const { data: key, error: kErr } = await sb.rpc("get_vapid_public_key");
  if (kErr || !key) throw new Error("Reminders aren't available right now.");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key as string) });
  const j = sub.toJSON();
  track("notifications_enabled");
  const { error } = await sb.rpc("save_push_subscription", {
    p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_user_agent: navigator.userAgent,
  });
  if (error) throw error;
}

/**
 * Runs on every app open. If this device already granted notification permission, make sure it still has a
 * live push subscription and that the server knows about it. iOS can silently drop or rotate subscriptions
 * (app updates, storage cleanup), which otherwise leaves the server sending to a dead endpoint.
 */
export async function resyncPush() {
  if (isNative()) return resyncNativePush();
  if (pushSupport() !== "supported" || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg) return;
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { data: key } = await sb.rpc("get_vapid_public_key");
    if (!key) return;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key as string) });
    track("push_resynced");
  }
  const j = sub.toJSON();
  await sb.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_user_agent: navigator.userAgent });
}

export async function disableReminders() {
  await saveCoachSettings({ enabled: false });
  if (isNative()) { await sb.from("push_subscriptions").delete().like("endpoint", "apns:%"); return; }
  const reg = await navigator.serviceWorker?.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }
}

// Per-user data kept on the device that isn't keyed by user id. Cleared on sign-out so the next account
// on a shared phone doesn't inherit it. The offline outbox is left alone; it's handled with its own owner check.
const DEVICE_USER_KEYS = ["tally_weather", "fathom_healthkit_on", "tally_pending_avatar", "tally_today_snapshot", "fathom.recent_drinks.v1", "fathom.stack.done"];

// Call before auth.signOut() while the session is still valid: stops this device getting the old
// account's pushes. coach_settings.enabled is left as is so the user's other devices keep working.
export async function forgetThisDevice() {
  try {
    if (isNative()) {
      await sb.from("push_subscriptions").delete().like("endpoint", "apns:%");
    } else if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
    }
  } catch { /* offline or no push support; sign-out should still go ahead */ }
  try { for (const k of DEVICE_USER_KEYS) localStorage.removeItem(k); } catch { /* storage disabled */ }
}

export async function sendTestReminder() {
  const { data, error } = await sb.functions.invoke("coach-push", { body: { action: "test" } });
  if (error) {
    // HTTP errors carry the Response; network failures carry the underlying error instead.
    const ctx = (error as { context?: unknown }).context;
    const msg = ctx instanceof Response ? (await ctx.json().catch(() => null))?.error : null;
    if (!msg && error.name === "FunctionsFetchError") throw new Error("Couldn't reach Fathom. Check your connection and try again.");
    throw new Error(msg || "Couldn't send a test notification.");
  }
  return data;
}

// ---------------------------------------------------------------- one-off reminders (0051)
export type OneOffReminder = { id: string; fire_at: string; note: string | null };
/** Reminders the coach scheduled ("Remind me at 3 PM") that haven't gone out yet. */
export async function fetchOneOffReminders(): Promise<OneOffReminder[]> {
  const { data, error } = await sb.from("coach_reminders_once").select("id, fire_at, note")
    .is("sent_at", null).gt("fire_at", new Date(Date.now() - 12 * 3600_000).toISOString()).order("fire_at");
  if (error) throw error;
  return (data ?? []) as OneOffReminder[];
}
export async function cancelOneOffReminder(id: string) {
  const { error } = await sb.from("coach_reminders_once").delete().eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- snooze from a reminder push (0147)
export type SnoozeResult = { kind: "set"; at: Date } | { kind: "quiet" };
const inWindow = (t: number, a: number, b: number) => (a <= b ? t >= a && t < b : t >= a || t < b);
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
/** "Remind me in an hour": one once-reminder about an hour out (rounded up to 5 min). Reuses a pending one within 70 min,
 *  and sets nothing when it would land in quiet hours or after the day's window ends. */
export async function snoozeReminder(bedMinute: number): Promise<SnoozeResult> {
  const now = Date.now();
  const pending = await fetchOneOffReminders();
  const near = pending.find((r) => { const t = Date.parse(r.fire_at); return t > now && t <= now + 70 * 60_000; });
  if (near) return { kind: "set", at: new Date(near.fire_at) };
  const at = new Date(Math.ceil((now + 60 * 60_000) / 300_000) * 300_000);
  const s = await fetchCoachSettings();
  const t = at.getHours() * 60 + at.getMinutes();
  const nextDay = at.toDateString() !== new Date(now).toDateString();
  const bed = bedMinute < 360 ? bedMinute + 1440 : bedMinute;
  const tt = nextDay ? t + 1440 : t;
  if ((s.quiet_start !== s.quiet_end && inWindow(t, hm(s.quiet_start), hm(s.quiet_end))) || tt >= bed) return { kind: "quiet" };
  const { data, error } = await sb.rpc("add_coach_reminder", { p_fire_at: at.toISOString(), p_note: null });
  if (error) throw error;
  const r = data as { ok: boolean; fire_at?: string; message?: string };
  if (!r.ok) throw new Error(r.message || "Couldn't set it");
  return { kind: "set", at: new Date(r.fire_at ?? at) };
}
