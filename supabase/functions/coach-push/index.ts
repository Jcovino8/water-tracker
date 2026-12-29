// coach-push: delivers coach reminders via Web Push.
// - Cron mode: called every 15 min by pg_cron with header x-coach-secret.
// - Test mode: called by a signed-in user (Bearer JWT) with {"action":"test"}.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let secrets: Record<string, string> | null = null;
async function getSecrets() {
  if (secrets) return secrets;
  const { data, error } = await admin.from("app_secrets").select("key, value");
  if (error) throw error;
  secrets = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  webpush.setVapidDetails(secrets.vapid_subject || "mailto:support@fathomhydration.com", secrets.vapid_public_key, secrets.vapid_private_key);
  return secrets;
}

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

// ---------------------------------------------------------------- APNs (native iOS app)
// Secrets in app_secrets: apns_key_p8 (contents of the .p8), apns_key_id, apns_team_id,
// apns_bundle_id (default com.fathom.hydration), apns_env ("production" | "development").
let apnsJwt: { token: string; at: number } | null = null;
const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
async function apnsToken(s: Record<string, string>) {
  if (apnsJwt && Date.now() - apnsJwt.at < 45 * 60_000) return apnsJwt.token;
  const pem = s.apns_key_p8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: s.apns_key_id }));
  const claims = b64url(JSON.stringify({ iss: s.apns_team_id, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${claims}`));
  apnsJwt = { token: `${head}.${claims}.${b64url(sig)}`, at: Date.now() };
  return apnsJwt.token;
}
// Hydration reminder kinds from coach_claim_notifications. Social, goal-hit, fill-in, creatine and weekly pushes get no actions.
const REMINDER_TAG = /^tally-(kickoff|slump|streak|behind|test)$/;
async function sendApns(s: Record<string, string>, deviceToken: string, c: { title: string; body: string; url: string; tag: string }) {
  const host = s.apns_env === "development" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const res = await fetch(`https://${host}/3/device/${deviceToken}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${await apnsToken(s)}`, "apns-topic": s.apns_bundle_id || "com.fathom.hydration",
      "apns-push-type": "alert", "apns-priority": "10", "apns-collapse-id": c.tag.slice(0, 64),
    },
    // 0041: hydration reminders get the FATHOM_LOG category (Log my bottle / Log 8 oz actions). Everything else gets none.
    // Older app builds don't register the category, so iOS ignores it there.
    body: JSON.stringify({ aps: { alert: { title: c.title, body: c.body }, sound: "default", "thread-id": c.tag, ...(REMINDER_TAG.test(c.tag) ? { category: "FATHOM_LOG" } : {}) }, url: c.url }),
  });
  return res.status;
}

type Claim = { user_id: string; title: string; body: string; url: string; tag: string };

/** One subject line and one block of content: no line breaks, and a subject short enough not to wrap. */
const flat = (t: string, max: number) => { const s = (t ?? "").replace(/\s+/g, " ").trim(), c = [...s]; return c.length > max ? c.slice(0, max - 1).join("").trimEnd() + "\u2026" : s; };

async function deliver(claims: Claim[]) {
  let sent = 0, failed = 0;
  for (const claim of claims) {
    const c = { ...claim, title: flat(claim.title, 38), body: flat(claim.body, 150) };
    const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", c.user_id);
    let delivered = 0;
    for (const s of subs ?? []) {
      // Native iOS devices are stored as "apns:<device token>".
      if (s.endpoint.startsWith("apns:")) {
        const sec = secrets ?? {};
        if (!sec.apns_key_p8 || !sec.apns_key_id || !sec.apns_team_id) { failed++; continue; }
        try {
          const st = await sendApns(sec, s.endpoint.slice(5), c);
          if (st === 200) { delivered++; sent++; } else failed++;
          await admin.rpc("coach_mark_delivery", { p_endpoint: s.endpoint, p_ok: st === 200, p_gone: st === 410 });
        } catch { failed++; }
        continue;
      }
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: c.title, body: c.body, url: c.url, tag: c.tag }),
          { TTL: 60 * 60, urgency: "normal" },
        );
        delivered++; sent++;
        await admin.rpc("coach_mark_delivery", { p_endpoint: s.endpoint, p_ok: true, p_gone: false });
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode ?? 0;
        await admin.rpc("coach_mark_delivery", { p_endpoint: s.endpoint, p_ok: false, p_gone: code === 404 || code === 410 });
      }
    }
    if (delivered) {
      await admin.from("coach_notifications").update({ delivered }).eq("user_id", c.user_id).eq("title", claim.title)
        .gte("sent_at", new Date(Date.now() - 5 * 60_000).toISOString());
    }
  }
  return { claimed: claims.length, sent, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const s = await getSecrets();

    const cronSecret = req.headers.get("x-coach-secret") ?? "";
    if (cronSecret) {
      if (!safeEqual(cronSecret, s.coach_cron_secret)) return json({ error: "Forbidden" }, 403);
      const cronBody = await req.json().catch(() => ({}));
      if (cronBody.action === "notify") {
        // Deliver one social notification (friend request / accepted) queued by a database trigger.
        const { data: n } = await admin.from("coach_notifications").select("id, user_id, kind, title, body, url, delivered")
          .eq("id", String(cronBody.id ?? "")).in("kind", ["friend_request", "friend_accepted", "group_invite", "challenge_invite", "challenge_accepted", "group_join", "group_message", "report"])
          .gte("sent_at", new Date(Date.now() - 5 * 60_000).toISOString()).maybeSingle();
        if (!n || n.delivered) return json({ error: "Nothing to deliver." }, 404);
        // Respect the recipient's quiet hours for social pushes (0066a). The row stays, so the in-app list still shows it.
        // Moderation reports go to the reviewer regardless.
        if (n.kind !== "report") {
          const { data: quiet, error: qErr } = await admin.rpc("in_quiet_hours", { p_uid: n.user_id });
          if (qErr) console.error("quiet hours check failed", qErr.message);
          if (quiet === true) return json({ claimed: 1, sent: 0, failed: 0, quiet: true });
        }
        const r = await deliver([{ user_id: n.user_id, title: n.title, body: n.body, url: n.url, tag: `tally-${n.kind}` }]);
        await admin.from("coach_notifications").update({ delivered: Math.max(1, r.sent) }).eq("id", n.id);
        return json(r);
      }
      const { data, error } = await admin.rpc("coach_claim_notifications", { p_force_user: null });
      // Log and keep going so one failing claim doesn't block the weekly and creatine ones (0069).
      if (error) console.error("coach claim failed", error.message);
      // Sunday-evening "leaderboard resets at midnight" reminders (no-op the rest of the week).
      const { data: weekly, error: wErr } = await admin.rpc("claim_weekly_reset_notifications");
      if (wErr) console.error("weekly reset claim failed", wErr.message);
      const { data: creatine, error: cErr } = await admin.rpc("claim_creatine_reminders");
      if (cErr) console.error("creatine claim failed", cErr.message);
      return json(await deliver([...((data ?? []) as Claim[]), ...((weekly ?? []) as Claim[]), ...((creatine ?? []) as Claim[])]));
    }

    // Test mode: verify the caller's own session.
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: uErr } = await admin.auth.getUser(token);
    if (uErr || !u.user) return json({ error: "Sign in again." }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === "nudge" || body.action === "cheer") {
      // Deliver a nudge (nudge_friend) or cheer (cheer_friend, 0044) the caller just created.
      // Claim it atomically (delivered 0 -> 1) before sending, so parallel calls with one id deliver once (0121).
      const { data: n } = await admin.from("coach_notifications").update({ delivered: 1 })
        .eq("id", String(body.id ?? "")).eq("sender_id", u.user.id).eq("kind", body.action).eq("delivered", 0)
        .gte("sent_at", new Date(Date.now() - 5 * 60_000).toISOString()).select("id, user_id, title, body, url").maybeSingle();
      if (!n) return json({ error: "Nothing to deliver." }, 404);
      const r = await deliver([{ user_id: n.user_id, title: n.title, body: n.body, url: n.url, tag: `tally-${body.action}` }]);
      await admin.from("coach_notifications").update({ delivered: Math.max(1, r.sent) }).eq("id", n.id);
      return json(r);
    }
    if (body.action !== "test") return json({ error: "Unsupported action." }, 400);
    // Rate limit tests: 5 per hour.
    const { count } = await admin.from("coach_notifications").select("id", { count: "exact", head: true })
      .eq("user_id", u.user.id).eq("kind", "test").gte("sent_at", new Date(Date.now() - 3600_000).toISOString());
    if ((count ?? 0) >= 5) return json({ error: "Too many test notifications. Try again later." }, 429);
    const { data, error } = await admin.rpc("coach_claim_notifications", { p_force_user: u.user.id });
    if (error) throw error;
    const result = await deliver((data ?? []) as Claim[]);
    if (!result.sent) return json({ error: "No active device. Turn reminders off and on again.", ...result }, 409);
    return json(result);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong." }, 500);
  }
});
