// health-sync: wearable connections for Fathom.
//  POST {action:"start", provider:"whoop"}   (user JWT)  -> {url} to begin OAuth
//  GET  ?code=&state=                          (WHOOP redirect) -> stores tokens, syncs, redirects to the app
//  POST {action:"sync"}                        (user JWT)  -> sync this user's providers now
//  POST {action:"disconnect", provider}        (user JWT)
//  POST {action:"cron"}                        (x-coach-secret) -> hourly sync for everyone connected
//  POST Apple Health payload                   (Authorization: Bearer tly_...) -> from an iOS Shortcut
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const APP_URL = Deno.env.get("APP_URL") ?? "https://water-tracker-blush.vercel.app";
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/health-sync`;
const WHOOP = { auth: "https://api.prod.whoop.com/oauth/oauth2/auth", token: "https://api.prod.whoop.com/oauth/oauth2/token", api: "https://api.prod.whoop.com/developer" };
const WHOOP_SCOPES = "offline read:workout read:recovery read:sleep";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-coach-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const redirect = (path: string) => new Response(null, { status: 302, headers: { Location: `${APP_URL}${path}` } });

let secrets: Record<string, string> | null = null;
async function secret(key: string) {
  const env = Deno.env.get(key.toUpperCase());
  if (env) return env;
  if (!secrets) {
    const { data } = await admin.from("app_secrets").select("key, value");
    secrets = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  }
  return secrets[key] ?? "";
}
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const num = (v: unknown) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : null; };
async function userTz(uid: string) {
  const { data } = await admin.from("profiles").select("timezone").eq("id", uid).maybeSingle();
  return data?.timezone || "America/New_York";
}
const localDay = (iso: string | Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
/** Minutes after local midnight. */
/** UTC instant of 12:00 local time on `day` in `tz`, so tally_day_in(started_at, tz) maps back to `day`. */
function localNoonIso(day: string, tz: string) {
  const guess = Date.parse(`${day}T12:00:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return new Date(guess - (wall - guess)).toISOString();
}
const localMinute = (iso: string | Date, tz: string) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  return Number(p.find((x) => x.type === "hour")?.value ?? 0) * 60 + Number(p.find((x) => x.type === "minute")?.value ?? 0);
};
/** Bedtime as minutes from the previous evening's midnight (after-midnight bedtimes become >= 1440). */
const bedMinute = (m: number) => (m < 16 * 60 ? m + 1440 : m);
const hhmmToMin = (v: unknown) => (typeof v === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(v) ? Number(v.split(":")[0]) * 60 + Number(v.split(":")[1]) : null);

async function userFromJwt(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user?.id ?? null;
}

// ---------------------------------------------------------------- WHOOP
async function whoopCreds() {
  const id = await secret("whoop_client_id"), sec = await secret("whoop_client_secret");
  if (!id || !sec) throw new Error("WHOOP isn't set up yet. Add WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET.");
  return { id, sec };
}

async function whoopToken(params: Record<string, string>) {
  const { id, sec } = await whoopCreds();
  const res = await fetch(WHOOP.token, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: id, client_secret: sec }),
  });
  if (!res.ok) throw new Error(`WHOOP token error ${res.status}`);
  return await res.json() as { access_token: string; refresh_token?: string; expires_in: number };
}

async function whoopAccess(uid: string): Promise<string> {
  const read = async () =>
    (await admin.from("health_connections").select("*").eq("user_id", uid).eq("provider", "whoop").single()).data;
  const fresh = (r: { access_token?: string | null; expires_at?: string | null } | null) =>
    !!r?.access_token && !!r.expires_at && new Date(r.expires_at).getTime() > Date.now() + 5 * 60_000;
  const c = await read();
  if (!c?.refresh_token) throw new Error("Not connected");
  if (fresh(c)) return c.access_token as string;
  // WHOOP refresh tokens are single-use. Overlapping syncs (cron, Sync now, disconnect) must not both rotate it (0067):
  // only the caller whose refresh_token is still the stored one writes, and a loser reuses the winner's token.
  const adoptWinner = async () => {
    for (let i = 0; i < 3; i++) {
      const r = await read();
      if (r?.refresh_token && r.refresh_token !== c.refresh_token && fresh(r)) return r.access_token as string;
      await new Promise((res) => setTimeout(res, 1000));
    }
    return null;
  };
  let t: Awaited<ReturnType<typeof whoopToken>>;
  try {
    t = await whoopToken({ grant_type: "refresh_token", refresh_token: c.refresh_token, scope: "offline" });
  } catch (e) {
    const won = await adoptWinner();
    if (won) return won;
    throw e;
  }
  const { data: upd } = await admin.from("health_connections").update({
    access_token: t.access_token, refresh_token: t.refresh_token ?? c.refresh_token,
    expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
  }).eq("user_id", uid).eq("provider", "whoop").eq("refresh_token", c.refresh_token).select("user_id");
  if (!upd?.length) {
    // Someone else rotated first; their pair is the one stored, so use it rather than overwrite it.
    const won = await adoptWinner();
    if (won) return won;
  }
  return t.access_token;
}

async function whoopGet(token: string, path: string, start: string) {
  const out: Record<string, unknown>[] = [];
  let next: string | undefined;
  for (let page = 0; page < 4; page++) {
    const q = new URLSearchParams({ start, limit: "25", ...(next ? { nextToken: next } : {}) });
    const res = await fetch(`${WHOOP.api}${path}?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new Error("WHOOP access was revoked. Reconnect to keep syncing.");
    if (!res.ok) throw new Error(`WHOOP ${path} ${res.status}`);
    const body = await res.json();
    out.push(...(body.records ?? []));
    next = body.next_token;
    if (!next) break;
  }
  return out;
}

async function syncWhoop(uid: string) {
  const token = await whoopAccess(uid);
  const tz = await userTz(uid);
  const start = new Date(Date.now() - 3 * 86400_000).toISOString();

  const workouts = await whoopGet(token, "/v2/activity/workout", start);
  const wRows = workouts.filter((w) => w.score_state === "SCORED" || w.score).map((w) => {
    const s = (w.score ?? {}) as Record<string, number>;
    const minutes = (new Date(w.end as string).getTime() - new Date(w.start as string).getTime()) / 60000;
    const strain = s.strain ?? null;
    return {
      user_id: uid, provider: "whoop", external_id: String(w.id), started_at: w.start as string,
      minutes: Math.max(0, Math.min(1440, Math.round(minutes))),
      sport: String(w.sport_name ?? "Workout").replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()).slice(0, 40),
      intensity: strain == null ? "moderate" : strain >= 14 ? "hard" : strain >= 8 ? "moderate" : "light",
      avg_hr: s.average_heart_rate ?? null, strain, kilojoules: s.kilojoule ?? null,
    };
  });
  if (wRows.length) await admin.from("health_workouts").upsert(wRows, { onConflict: "user_id,provider,external_id" });

  const daily = new Map<string, { recovery_score?: number; sleep_hours?: number; resting_hr?: number; wake_minute?: number; bed_minute?: number }>();
  for (const r of await whoopGet(token, "/v2/recovery", start)) {
    const s = r.score as Record<string, number> | undefined;
    if (!s) continue;
    const d = localDay(r.created_at as string, tz);
    daily.set(d, { ...daily.get(d), recovery_score: s.recovery_score, resting_hr: s.resting_heart_rate });
  }
  for (const r of await whoopGet(token, "/v2/activity/sleep", start)) {
    if (r.nap) continue;
    const st = ((r.score as Record<string, unknown> | undefined)?.stage_summary ?? {}) as Record<string, number>;
    if (!st.total_in_bed_time_milli) continue;
    const d = localDay(r.end as string, tz);
    const hours = Math.round(((st.total_in_bed_time_milli - (st.total_awake_time_milli ?? 0)) / 3_600_000) * 10) / 10;
    const bed = bedMinute(localMinute(r.start as string, tz));
    daily.set(d, { ...daily.get(d), sleep_hours: hours, wake_minute: localMinute(r.end as string, tz), ...(bed <= 2160 ? { bed_minute: bed } : {}) });
  }
  const dRows = [...daily].map(([local_day, v]) => ({ user_id: uid, provider: "whoop", local_day, ...v }));
  if (dRows.length) await admin.from("health_daily").upsert(dRows, { onConflict: "user_id,provider,local_day" });
  return { workouts: wRows.length, days: dRows.length };
}

async function syncUser(uid: string) {
  const { data: conns } = await admin.from("health_connections").select("provider").eq("user_id", uid);
  const results: Record<string, unknown> = {};
  for (const c of conns ?? []) {
    if (c.provider !== "whoop") continue; // Apple pushes to us; others not live yet
    try {
      results.whoop = await syncWhoop(uid);
      await admin.from("health_connections").update({ last_sync_at: new Date().toISOString(), last_error: null }).eq("user_id", uid).eq("provider", "whoop");
    } catch (e) {
      results.whoop = { error: (e as Error).message };
      await admin.from("health_connections").update({ last_error: (e as Error).message.slice(0, 200) }).eq("user_id", uid).eq("provider", "whoop");
    }
  }
  await admin.rpc("refresh_dynamic_goal", { p_uid: uid });
  return results;
}

// ---------------------------------------------------------------- Apple Health (iOS Shortcut)
async function ingestApple(token: string, body: Record<string, unknown>) {
  const { data: c } = await admin.from("health_connections").select("user_id").eq("provider", "apple").eq("ingest_token_hash", await sha256(token)).maybeSingle();
  if (!c) return json({ ok: false, error: "Unknown token. Create a new one in Fathom → Profile → Health sync." }, 401);
  const { status, ...r } = await applyAppleDay(c.user_id as string, body);
  return json(r, status ?? 200);
}

/** A real calendar date (YYYY-MM-DD) from the last 7 days up to today in `tz`, else null (0048). */
function recentDay(v: unknown, tz: string): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  if (new Date(t).toISOString().slice(0, 10) !== v) return null; // 2026-02-31, 2026-13-01
  const today = localDay(new Date(), tz);
  const [ty, tm, td] = today.split("-").map(Number);
  const diffDays = (Date.UTC(ty, tm - 1, td) - t) / 86_400_000;
  return diffDays >= 0 && diffDays <= 7 ? v : null;
}

/** Shared by the Shortcut ingest and the native iOS app (HealthKit). */
async function applyAppleDay(uid: string, body: Record<string, unknown>): Promise<Record<string, unknown> & { status?: number }> {
  const tz = await userTz(uid);
  // Anything not shaped like YYYY-MM-DD still means "today" (as before); a well-formed date must be real and recent.
  const shaped = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date);
  const day = shaped ? recentDay(body.date, tz) : localDay(new Date(), tz);
  if (!day) return { ok: false, error: "Date out of range.", status: 400 };

  const minutes = num(body.exercise_minutes);
  const kcal = num(body.active_kcal);
  const sleep = num(body.sleep_hours);
  const wake = hhmmToMin(body.wake_time);
  const bedRaw = hhmmToMin(body.bed_time);
  const bed = bedRaw == null ? null : bedMinute(bedRaw);
  let workouts = 0;
  if (minutes != null && minutes >= 5 && minutes <= 600) {
    const perMin = kcal != null && minutes > 0 ? kcal / minutes : null;
    await admin.from("health_workouts").upsert({
      user_id: uid, provider: "apple", external_id: `exercise-${day}`, started_at: localNoonIso(day, tz),
      minutes: Math.round(minutes), sport: "Apple Health exercise",
      intensity: perMin == null ? "moderate" : perMin >= 10 ? "hard" : perMin >= 6 ? "moderate" : "light",
      kilojoules: kcal != null ? Math.round(kcal * 4.184) : null,
    }, { onConflict: "user_id,provider,external_id" });
    workouts = 1;
  }
  const dayRow: Record<string, unknown> = {};
  if (sleep != null && sleep > 0 && sleep < 16) dayRow.sleep_hours = Math.round(sleep * 10) / 10;
  if (wake != null) dayRow.wake_minute = wake;
  if (bed != null && bed <= 2160) dayRow.bed_minute = bed;
  if (Object.keys(dayRow).length) {
    await admin.from("health_daily").upsert({ user_id: uid, provider: "apple", local_day: day, ...dayRow }, { onConflict: "user_id,provider,local_day" });
  }
  await admin.from("health_connections").update({ last_sync_at: new Date().toISOString(), last_error: null }).eq("user_id", uid).eq("provider", "apple");
  await admin.rpc("refresh_dynamic_goal", { p_uid: uid });
  return { ok: true, day, workouts, sleep: sleep ?? null, message: "Synced to Fathom" };
}

// WHOOP connect: bound states (new clients) must be finished by the same signed-in user (0087). Unbound states are what
// the live main client still creates; set LEGACY_UNBOUND_OK = false once main ships the bind/finish client.
const STATE_TTL_MS = 10 * 60_000;
const LEGACY_UNBOUND_OK = true;

// ---------------------------------------------------------------- router
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);

  // OAuth callback from WHOOP
  if (req.method === "GET") {
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code");
    // Bound states (0087) are only read here; "finish" consumes them. Legacy states are consumed here as before.
    const { data: peek } = await admin.from("health_oauth_states").select().eq("state", state).maybeSingle();
    const { data: st } = peek?.bound ? { data: peek } : await admin.from("health_oauth_states").delete().eq("state", state).select().maybeSingle();
    // Started from the iOS app: return to the app via its URL scheme so the in-app browser closes.
    const back = (q: string) => st?.native
      ? new Response(null, { status: 302, headers: { Location: `fathom://health?${q}` } })
      : redirect(`/health?${q}`);
    if (url.searchParams.get("error")) return back("error=denied");
    if (!st || !code || Date.now() - new Date(st.created_at).getTime() > STATE_TTL_MS) return back("error=expired");
    if (st.bound) {
      // 0087: hand the code back to the signed-in app, which proves who it is with action "finish". Nothing is stored here,
      // so a connect link started by someone else can't attach this WHOOP account to their Fathom account.
      return back(new URLSearchParams({ whoop_code: code, state }).toString());
    }
    if (!LEGACY_UNBOUND_OK) return back("error=expired");
    try {
      const t = await whoopToken({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI });
      await admin.from("health_connections").upsert({
        user_id: st.user_id, provider: "whoop", access_token: t.access_token, refresh_token: t.refresh_token ?? null,
        expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(), last_error: null,
      }, { onConflict: "user_id,provider" });
      await syncUser(st.user_id);
      return back("connected=whoop");
    } catch {
      return back("error=whoop");
    }
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;

  // Apple Health Shortcut
  const bearer = auth.replace(/^Bearer\s+/i, "");
  if (bearer.startsWith("tly_")) return ingestApple(bearer, body);

  if (body.action === "cron") {
    if (!safeEqual(req.headers.get("x-coach-secret") ?? "", await secret("coach_cron_secret"))) return json({ error: "Forbidden" }, 403);
    // Rotate through everyone: least recently synced first, a bounded batch, 5 at a time, and a time budget
    // so the hourly run always finishes well inside the edge wall-clock limit (0048).
    const { data } = await admin.from("health_connections").select("user_id")
      .eq("provider", "whoop").order("last_sync_at", { ascending: true, nullsFirst: true }).limit(50);
    const queue = (data ?? []).map((r) => r.user_id as string);
    const deadline = Date.now() + 60_000;
    let n = 0;
    await Promise.all(Array.from({ length: 5 }, async () => {
      while (queue.length && Date.now() < deadline) {
        const id = queue.shift()!;
        try { await syncUser(id); n++; } catch { /* recorded in last_error by syncUser */ }
      }
    }));
    return json({ ok: true, synced: n, deferred: queue.length });
  }

  const uid = await userFromJwt(req);
  if (!uid) return json({ error: "Sign in again." }, 401);

  if (body.action === "start") {
    if (body.provider !== "whoop") return json({ error: "That service isn't available yet." }, 400);
    try {
      const { id } = await whoopCreds();
      const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      await admin.from("health_oauth_states").delete().lt("created_at", new Date(Date.now() - 3600_000).toISOString());
      await admin.from("health_oauth_states").insert({ state, user_id: uid, provider: "whoop", native: body.native === true, bound: body.bind === true });
      const q = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: REDIRECT_URI, scope: WHOOP_SCOPES, state });
      return json({ url: `${WHOOP.auth}?${q}` });
    } catch (e) {
      return json({ error: (e as Error).message }, 503);
    }
  }
  if (body.action === "finish") {
    const state = String(body.state ?? ""), code = String(body.code ?? "");
    const { data: st } = await admin.from("health_oauth_states").delete().eq("state", state).eq("bound", true).select().maybeSingle();
    if (!st || !code || Date.now() - new Date(st.created_at).getTime() > STATE_TTL_MS) return json({ error: "That link expired. Try connecting again." }, 400);
    if (st.user_id !== uid) return json({ error: "That connection link wasn't started on this account. Try Connect again." }, 403);
    try {
      const t = await whoopToken({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI });
      await admin.from("health_connections").upsert({
        user_id: uid, provider: "whoop", access_token: t.access_token, refresh_token: t.refresh_token ?? null,
        expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(), last_error: null,
      }, { onConflict: "user_id,provider" });
      await syncUser(uid);
      return json({ ok: true });
    } catch {
      return json({ error: "Couldn't connect WHOOP. Try again." }, 502);
    }
  }
  if (body.action === "apple_native") {
    // Native app read HealthKit directly. Make sure the Apple connection exists, then apply the day.
    const { data: existing } = await admin.from("health_connections").select("user_id").eq("user_id", uid).eq("provider", "apple").maybeSingle();
    if (!existing) await admin.from("health_connections").insert({ user_id: uid, provider: "apple" });
    const { status, ...r } = await applyAppleDay(uid, body);
    return json(r, status ?? 200);
  }
  if (body.action === "sync") {
    // One manual sync per minute per user (0048). The claim is atomic, so parallel taps can't both get through.
    const since = new Date(Date.now() - 60_000).toISOString();
    const { data: claimed } = await admin.from("health_connections").update({ last_manual_sync_at: new Date().toISOString() })
      .eq("user_id", uid).eq("provider", "whoop").or(`last_manual_sync_at.is.null,last_manual_sync_at.lt.${since}`).select("user_id");
    if (!claimed?.length) {
      const { data: has } = await admin.from("health_connections").select("user_id").eq("user_id", uid).eq("provider", "whoop").maybeSingle();
      if (has) return json({ ok: true, throttled: true, results: {} });
    }
    return json({ ok: true, results: await syncUser(uid) });
  }
  if (body.action === "disconnect") {
    if (body.provider === "whoop") {
      try { await fetch(`${WHOOP.api}/v2/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${await whoopAccess(uid)}` } }); } catch { /* already revoked */ }
    }
    const p = String(body.provider);
    await admin.from("health_connections").delete().eq("user_id", uid).eq("provider", p);
    await admin.from("health_workouts").delete().eq("user_id", uid).eq("provider", p);
    await admin.from("health_daily").delete().eq("user_id", uid).eq("provider", p);
    // Only today and later: past goals (and the streaks built on them) stay as they were. Matches disconnect_health.
    await admin.from("daily_adjustments").delete().eq("user_id", uid).eq("source", p).gte("local_day", localDay(new Date(), await userTz(uid)));
    await admin.rpc("refresh_dynamic_goal", { p_uid: uid });
    return json({ ok: true });
  }
  return json({ error: "Unknown action" }, 400);
});
