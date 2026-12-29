import { createClient } from "jsr:@supabase/supabase-js@2";
import { appleClientSecret, APPLE_CLIENT_ID } from "./apple.ts";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const WHOOP = { token: "https://api.prod.whoop.com/oauth/oauth2/token", api: "https://api.prod.whoop.com/developer" };

// deno-lint-ignore no-explicit-any
async function secretOf(admin: any, key: string) {
  const env = Deno.env.get(key.toUpperCase());
  if (env) return env;
  const { data } = await admin.from("app_secrets").select("value").eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? "";
}

/** Revoke the Sign in with Apple grant (Apple's account-deletion requirement). Best-effort, never throws. */
// deno-lint-ignore no-explicit-any
async function revokeApple(admin: any, uid: string) {
  try {
    const { data: row } = await admin.from("apple_siwa_tokens").select("refresh_token").eq("user_id", uid).maybeSingle();
    if (!row?.refresh_token) return "none";
    const secret = await appleClientSecret(admin);
    if (!secret) { console.log("delete-account: Apple key not configured, can't revoke"); return "no_key"; }
    const res = await fetch("https://appleid.apple.com/auth/revoke", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: APPLE_CLIENT_ID, client_secret: secret, token: row.refresh_token, token_type_hint: "refresh_token" }),
      signal: AbortSignal.timeout(6000),
    });
    console.log("delete-account: apple revoke", res.status);
    return res.ok ? "revoked" : `http_${res.status}`;
  } catch (e) { console.log("delete-account: apple revoke failed", String(e)); return "error"; }
}

/** Revoke Fathom's WHOOP OAuth access. Best-effort, never throws. */
// deno-lint-ignore no-explicit-any
async function revokeWhoop(admin: any, uid: string) {
  try {
    const { data: c } = await admin.from("health_connections").select("access_token, refresh_token, expires_at").eq("user_id", uid).eq("provider", "whoop").maybeSingle();
    if (!c) return "none";
    let access = c.access_token as string | null;
    if (!access || !c.expires_at || new Date(c.expires_at).getTime() < Date.now() + 60_000) {
      const [id, sec] = await Promise.all([secretOf(admin, "whoop_client_id"), secretOf(admin, "whoop_client_secret")]);
      if (!c.refresh_token || !id || !sec) return "no_token";
      const r = await fetch(WHOOP.token, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh_token, scope: "offline", client_id: id, client_secret: sec }),
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) return `refresh_${r.status}`;
      access = (await r.json()).access_token;
    }
    const res = await fetch(`${WHOOP.api}/v2/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(6000) });
    console.log("delete-account: whoop revoke", res.status);
    return res.ok ? "revoked" : `http_${res.status}`;
  } catch (e) { console.log("delete-account: whoop revoke failed", String(e)); return "error"; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Not signed in" }, 401);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "Not signed in" }, 401);
  const uid = u.user.id;
  // Revoke third-party grants first (in parallel, each time-boxed); failures never block deletion.
  const [apple, whoop] = await Promise.all([revokeApple(admin, uid), revokeWhoop(admin, uid)]);
  console.log("delete-account: revokes", JSON.stringify({ apple, whoop }));
  // Best-effort removal of uploaded photos.
  for (const bucket of ["avatars"]) {
    try {
      const { data: files } = await admin.storage.from(bucket).list(uid, { limit: 1000 });
      if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => uid + "/" + f.name));
    } catch { /* bucket may not exist */ }
  }
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return json({ error: error.message }, 500);
  // Groups handed off to another member (0077) can still point at a photo in this user's folder, which was
  // just removed. Clear it instead of copying the photo (0172). Best-effort.
  try {
    const { error: pe } = await admin.from("social_groups").update({ photo_url: null }).like("photo_url", `%/avatars/${uid}/%`);
    if (pe) console.log("delete-account: clear group photos failed", pe.message);
  } catch (e) { console.log("delete-account: clear group photos failed", String(e)); }
  return json({ ok: true });
});
