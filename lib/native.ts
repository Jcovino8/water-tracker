"use client";

// Bridge to native iOS features when running inside the Capacitor app. Every export is a safe no-op on the web.
// Plugins are imported lazily so the web bundle stays small.

import { browserSupabase as sb } from "@/lib/supabase-browser";
import { safePath } from "@/lib/safe-path";
import { errorText } from "@/lib/errors";

type CapWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } };
export function isNative(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as CapWindow).Capacitor?.isNativePlatform?.();
}

export const NATIVE_AUTH_REDIRECT = "fathom://auth/callback";


/** One-time setup: status bar, deep links (OAuth return, Universal Links from tags), notification taps. */
let started = false;
export async function initNative() {
  if (!isNative() || started) return;
  started = true;
  const [{ App }, { StatusBar, Style }, { Browser }] = await Promise.all([
    import("@capacitor/app"), import("@capacitor/status-bar"), import("@capacitor/browser"),
  ]);
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  App.addListener("appUrlOpen", async ({ url }) => {
    try {
      const u = new URL(url);
      if (u.protocol === "fathom:" && u.host === "health") {
        // WHOOP connect finished in the in-app browser.
        Browser.close().catch(() => {});
        window.location.replace(`/health${u.search}`);
        return;
      }
      if (u.protocol === "fathom:" && u.host === "quick") {
        // Home Screen widget tap (0120). Any app can open a fathom:// link, so /quick asks before logging (0108).
        const oz = u.searchParams.get("oz");
        markUntrustedNav();
        window.location.replace(oz === "bottle" || /^\d{1,3}$/.test(oz ?? "") ? `/quick?oz=${oz}` : "/");
        return;
      }
      if (u.protocol === "fathom:") {
        // OAuth return from the system browser (Google).
        Browser.close().catch(() => {});
        // Only same-site relative paths: a crafted fathom:// link must not send the web view to javascript: or another site.
        const next = safePath(u.searchParams.get("next")) ?? "/";
        const code = u.searchParams.get("code");
        const oauthError = u.searchParams.get("error_description") || u.searchParams.get("error");
        if (oauthError) { window.location.replace(`/auth/callback?error_description=${encodeURIComponent(oauthError)}`); return; }
        if (code) {
          const { error } = await sb.auth.exchangeCodeForSession(code);
          if (error) { window.location.replace(`/auth/callback?error_description=${encodeURIComponent("Sign-in didn't finish.")}`); return; }
        }
        markUntrustedNav();
        window.location.replace(next);
        return;
      }
      // Universal Link (e.g. a tag tap opening /nfc/<token>): stay in the app.
      if (u.host === window.location.host) { markUntrustedNav(); window.location.href = u.pathname + u.search; }
    } catch { /* ignore malformed */ }
  });
}

/** Ask for notification permission and register this iPhone for APNs. Returns false if denied. */
let pushStarted = false;
export async function registerNativePush(): Promise<boolean> {
  if (!isNative()) return false;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  let perm;
  try {
    perm = await PushNotifications.checkPermissions();
    if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
  } catch { return false; }
  if (perm.receive !== "granted") return false;
  if (!pushStarted) {
    pushStarted = true;
    PushNotifications.addListener("registration", async ({ value }) => {
      await sb.rpc("save_push_subscription", { p_endpoint: `apns:${value}`, p_p256dh: "apns", p_auth: "apns", p_user_agent: "ios-native" });
    });
    PushNotifications.addListener("pushNotificationActionPerformed", ({ actionId, notification }) => {
      // 0041: the FATHOM_LOG actions log straight from the banner via the one-tap /quick route.
      const url = (notification.data as { url?: string })?.url;
      const path = actionId === "LOG_BOTTLE" ? "/quick?oz=bottle" : actionId === "LOG_8" ? "/quick?oz=8" : actionId === "SNOOZE_1H" ? "/snooze" : safePath(url);
      if (path) window.location.href = path;
    });
  }
  try { await PushNotifications.register(); } catch { return false; }
  return true;
}
/** Re-register silently on launch if permission was already granted (tokens can rotate). */
export async function resyncNativePush() {
  if (!isNative()) return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const perm = await PushNotifications.checkPermissions().catch(() => null);
  if (perm?.receive === "granted") await registerNativePush();
}

/** Success notification haptic (UINotificationFeedbackGenerator .success) for the goal-hit moment (0025). */
export async function nativeSuccessHaptic() {
  if (!isNative()) return false;
  const { Haptics, NotificationType } = await import("@capacitor/haptics").catch(() => ({ Haptics: null, NotificationType: null }));
  if (!Haptics || !NotificationType) return false;
  Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  return true;
}

export async function nativeHaptic(ms: number) {
  if (!isNative()) return false;
  const { Haptics, ImpactStyle } = await import("@capacitor/haptics").catch(() => ({ Haptics: null, ImpactStyle: null }));
  if (!Haptics || !ImpactStyle) return false;
  Haptics.impact({ style: ms >= 20 ? ImpactStyle.Heavy : ms >= 10 ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
  return true;
}

export async function nativeShare(opts: { title?: string; text?: string; url?: string }) {
  if (!isNative()) return false;
  const { Share } = await import("@capacitor/share");
  await Share.share(opts).catch(() => {});
  return true;
}

// ---------------------------------------------------------------- Sign in

async function sha256hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Native Sign in with Apple sheet, exchanged for a Supabase session. */
export async function nativeAppleSignIn(): Promise<{ error?: string }> {
  const raw = crypto.randomUUID() + crypto.randomUUID();
  try {
    const { SignInWithApple } = await import("@capacitor-community/apple-sign-in");
    const { response } = await SignInWithApple.authorize({
      clientId: "com.fathom.hydration",
      redirectURI: "https://wlxxncpqcejeeapxpxvf.supabase.co/auth/v1/callback",
      scopes: "email name",
      nonce: await sha256hex(raw),
    });
    const { error } = await sb.auth.signInWithIdToken({ provider: "apple", token: response.identityToken, nonce: raw });
    if (error) return { error: errorText(error) };
    // Keep Apple's refresh token server-side so deleting the account can revoke it. Best-effort, never blocks sign-in.
    if (response.authorizationCode) void sb.functions.invoke("siwa-token", { body: { authorization_code: response.authorizationCode } }).catch(() => {});
    const name = [response.givenName, response.familyName].filter(Boolean).join(" ");
    if (name) {
      const { data } = await sb.auth.getUser();
      if (data.user) await sb.from("profiles").update({ display_name: name }).eq("id", data.user.id).eq("display_name", "New User");
    }
    return {};
  } catch (e) {
    const msg = (e as Error).message || "";
    return /cancel/i.test(msg) || msg.includes("1001") ? {} : { error: "Apple sign-in didn't finish. Try again." };
  }
}

/** Google (and other web OAuth) in the system browser; Google blocks sign-in inside embedded web views. */
export async function nativeOAuth(provider: "google", next: string): Promise<{ error?: string }> {
  const { Browser } = await import("@capacitor/browser");
  const { data, error } = await sb.auth.signInWithOAuth({
    provider, options: { redirectTo: `${NATIVE_AUTH_REDIRECT}?next=${encodeURIComponent(next)}`, skipBrowserRedirect: true },
  });
  if (error || !data.url) return { error: error?.message ?? "Couldn't start sign-in." };
  try { await Browser.open({ url: data.url, presentationStyle: "popover" }); } catch { return { error: "Couldn't open sign-in. Try again." }; }
  return {};
}

// ---------------------------------------------------------------- Core NFC

/** Scan a Fathom tag with the in-app reader. Resolves to the tag's app path (e.g. /nfc/<token>) or null. */
export async function scanTag(): Promise<string | null> {
  if (!isNative()) return null;
  const { CapacitorNfc } = await import("@capgo/capacitor-nfc");
  // No NFC hardware (simulator, iPad) or plugin missing: tell the user instead of doing nothing.
  const supported = await CapacitorNfc.isSupported().then((r) => r.supported, () => false);
  if (!supported) { window.alert("This iPhone can't read NFC tags."); return null; }
  return new Promise((resolve) => {
    let done = false;
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const finish = (v: string | null) => {
      if (done) return; done = true;
      CapacitorNfc.stopScanning().catch(() => {});
      for (const h of handles) h.then((x) => x.remove()).catch(() => {}); // don't pile up listeners across scans
      resolve(v);
    };
    handles.push(CapacitorNfc.addListener("nfcEvent", (ev) => {
      for (const r of ev.tag?.ndefMessage ?? []) {
        // NDEF URI record: first payload byte is the URI prefix code.
        const prefixes = ["", "http://www.", "https://www.", "http://", "https://"];
        const p = r.payload ?? [];
        const text = (prefixes[p[0]] ?? "") + new TextDecoder().decode(new Uint8Array(p.slice(1)));
        try {
          const u = new URL(text);
          if (u.pathname.startsWith("/nfc/")) return finish(u.pathname + u.search);
        } catch { /* not a URL */ }
      }
      finish(null);
    }));
    handles.push(CapacitorNfc.addListener("nfcSessionEnd", () => finish(null)));
    for (const h of handles) h.catch(() => finish(null));
    CapacitorNfc.startScanning({ invalidateAfterFirstRead: true, alertMessage: "Hold the top of your iPhone near your Fathom tag.", iosSessionType: "ndef" })
      .catch(() => finish(null));
  });
}

/** NDEF URI record (well-known type "U") with the shortest matching URI prefix code. */
function uriRecord(url: string) {
  const prefixes: [string, number][] = [["https://www.", 2], ["http://www.", 1], ["https://", 4], ["http://", 3]];
  const [pre, code] = prefixes.find(([p]) => url.startsWith(p)) ?? ["", 0];
  return { tnf: 1, type: [0x55], id: [], payload: [code, ...new TextEncoder().encode(url.slice(pre.length))] };
}

/**
 * Write a tap link to a blank or rewritable tag with Core NFC, optionally locking it (permanent).
 * Resolves { ok: true } on success, { ok: false } if the user cancelled, or { ok: false, error } on failure.
 */
export async function writeTagNative(url: string, lock: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isNative()) return { ok: false, error: "Open the Fathom app on your iPhone." };
  const { CapacitorNfc } = await import("@capgo/capacitor-nfc");
  const supported = await CapacitorNfc.isSupported().then((r) => r.supported, () => false);
  if (!supported) return { ok: false, error: "This iPhone can't write NFC tags." };
  return new Promise((resolve) => {
    let done = false, writing = false;
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const finish = (r: { ok: boolean; error?: string }) => {
      if (done) return; done = true;
      CapacitorNfc.stopScanning().catch(() => {});
      for (const h of handles) h.then((x) => x.remove()).catch(() => {});
      resolve(r);
    };
    handles.push(CapacitorNfc.addListener("nfcEvent", async (ev) => {
      if (writing || done) return;
      writing = true;
      if (ev.tag?.isWritable === false) return finish({ ok: false, error: "This tag is locked, so it can't be rewritten. Use a new tag." });
      try {
        await CapacitorNfc.write({ records: [uriRecord(url)], allowFormat: true });
        if (lock) await CapacitorNfc.makeReadOnly().catch(() => { throw new Error("lock"); });
        finish({ ok: true });
      } catch (e) {
        finish({ ok: false, error: (e as Error)?.message === "lock"
          ? "The link was written, but the tag couldn't be locked. It still works."
          : "Couldn't write the tag. Hold your iPhone still on the tag and try again." });
      }
    }));
    handles.push(CapacitorNfc.addListener("nfcSessionEnd", () => { if (!writing) finish({ ok: false }); }));
    for (const h of handles) h.catch(() => finish({ ok: false, error: "Couldn't start the tag reader." }));
    CapacitorNfc.startScanning({ invalidateAfterFirstRead: false, alertMessage: "Hold the top of your iPhone near your Fathom tag.", iosSessionType: "ndef" })
      .catch(() => finish({ ok: false, error: "Couldn't start the tag reader." }));
  });
}

// ---------------------------------------------------------------- HealthKit

const HK_KEY = "fathom_healthkit_on";
export const healthKitConnected = () => { try { return localStorage.getItem(HK_KEY) === "1"; } catch { return false; } };

export async function connectHealthKit(): Promise<{ ok: boolean; error?: string }> {
  if (!isNative()) return { ok: false, error: "Open the Fathom app on your iPhone." };
  const { Health } = await import("@capgo/capacitor-health");
  const avail = await Health.isAvailable().catch(() => ({ available: false }));
  if (!(avail as { available?: boolean }).available) return { ok: false, error: "Apple Health isn't available on this device." };
  try {
    await Health.requestAuthorization({ read: ["exerciseTime", "calories", "sleep"], write: ["dietaryWater"] });
  } catch {
    return { ok: false, error: "Couldn't open Apple Health permissions. Try again, or allow Fathom in the Health app › Sharing › Apps." };
  }
  try { localStorage.setItem(HK_KEY, "1"); } catch { /* ignore */ }
  return syncHealthKit();
}
export function disconnectHealthKit() { try { localStorage.removeItem(HK_KEY); } catch { /* ignore */ } }

const OZ_TO_L = 0.0295735;
/**
 * Save a plain-water log to Apple Health as a Water (dietaryWater) sample. Native + connected only; never throws.
 * Only plain water is written so Health never gets inaccurate data (no coffee, alcohol or other drinks).
 * The plugin has no delete API, so later edits or deletes in Fathom are not mirrored to Health.
 */
export async function saveWaterToHealth(oz: number, at?: string, entryId?: string | null): Promise<void> {
  if (!isNative() || !healthKitConnected() || !(oz > 0)) return;
  try {
    const { Health } = await import("@capgo/capacitor-health");
    const when = at ?? new Date().toISOString();
    await Health.saveSample({
      dataType: "dietaryWater", value: Math.round(oz * OZ_TO_L * 10000) / 10000, startDate: when, endDate: when,
      metadata: entryId ? { HKExternalUUID: entryId } : undefined,
    });
  } catch { /* permission denied or Health unavailable: Fathom's own log is unaffected */ }
}

/** Read today's exercise, active energy and last night's sleep, and send them to Fathom. */
export async function syncHealthKit(): Promise<{ ok: boolean; error?: string }> {
  if (!isNative() || !healthKitConnected()) return { ok: false };
  const { Health } = await import("@capgo/capacitor-health");
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const now = new Date();
  const sum = async (dataType: "exerciseTime" | "calories") => {
    const r = await Health.queryAggregated({ dataType, startDate: start.toISOString(), endDate: now.toISOString(), bucket: "day", aggregation: "sum" }).catch(() => null);
    return r?.samples?.reduce((a, s) => a + (s.value || 0), 0) ?? null;
  };
  const [minutes, kcal] = await Promise.all([sum("exerciseTime"), sum("calories")]);
  // Sleep: asleep samples from 6 PM yesterday to now.
  const sleepFrom = new Date(start.getTime() - 6 * 3600_000);
  const sleep = await Health.readSamples({ dataType: "sleep", startDate: sleepFrom.toISOString(), endDate: now.toISOString(), limit: 500 }).catch(() => null);
  let asleepMs = 0, bed: Date | null = null, wake: Date | null = null;
  for (const s of sleep?.samples ?? []) {
    const st = (s as { sleepState?: string }).sleepState ?? "";
    if (/awake|inBed/i.test(st)) continue;
    const a = new Date(s.startDate), b = new Date(s.endDate);
    asleepMs += b.getTime() - a.getTime();
    if (!bed || a < bed) bed = a;
    if (!wake || b > wake) wake = b;
  }
  const hhmm = (d: Date | null) => (d ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : undefined);
  const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const { error } = await sb.functions.invoke("health-sync", {
    body: {
      action: "apple_native", date: day,
      exercise_minutes: minutes, active_kcal: kcal,
      sleep_hours: asleepMs ? asleepMs / 3600_000 : undefined, bed_time: hhmm(bed), wake_time: hhmm(wake),
    },
  });
  return error ? { ok: false, error: errorText(error) } : { ok: true };
}

import { useSyncExternalStore } from "react";
const noop = () => () => {};
/** Hydration-safe: false during SSR, true after hydration inside the iOS app. */
export function useIsNative() { return useSyncExternalStore(noop, isNative, () => false); }

/** A link from outside (any fathom:// or Universal Link) can point anywhere in the app, so pages that act on load
 *  (like /quick logging a drink) must not treat the next page as the user's own action (0108). */
const UNTRUSTED_NAV = "fathom:untrusted-nav";
function markUntrustedNav() {
  try { sessionStorage.setItem(UNTRUSTED_NAV, String(Date.now())); } catch { /* storage off */ }
}
/** True (once) when this page load came from an outside deep link in the last minute. */
export function consumeUntrustedNav(): boolean {
  try {
    const t = Number(sessionStorage.getItem(UNTRUSTED_NAV) || 0);
    sessionStorage.removeItem(UNTRUSTED_NAV);
    return t > 0 && Date.now() - t < 60_000;
  } catch { return false; }
}

// ---------------------------------------------------------------- widget (0120)
export type WidgetSnapshot = { todayOz: number; goalOz: number; streak: number; nextOz: number; nextTime: string; nextAt: number; dayDone: boolean; day: string; bottleOz: number };
type WidgetBridgePlugin = { update(s: WidgetSnapshot): Promise<void>; clear(): Promise<void> };
let widgetBridge: WidgetBridgePlugin | null = null;
async function bridge() {
  if (!isNative()) return null;
  if (!widgetBridge) { const { registerPlugin } = await import("@capacitor/core"); widgetBridge = registerPlugin<WidgetBridgePlugin>("WidgetBridge"); }
  return widgetBridge;
}
let lastWidget = "";
/** Hands Home's numbers to the iOS widget. No-op on the web and on app builds without the widget. */
export async function updateWidget(s: WidgetSnapshot) {
  const key = JSON.stringify(s);
  if (key === lastWidget) return;
  lastWidget = key;
  await (await bridge())?.update(s).catch(() => { lastWidget = ""; });
}
/** On sign-out the widget goes back to "Open Fathom to start". */
export async function clearWidget() {
  lastWidget = "";
  await (await bridge())?.clear().catch(() => {});
}
