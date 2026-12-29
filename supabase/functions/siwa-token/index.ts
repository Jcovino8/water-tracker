// siwa-token: after a native Sign in with Apple, exchange the one-time authorization code for a refresh token
// and keep it (service-role table apple_siwa_tokens) so delete-account can revoke it at Apple.
//  POST {authorization_code}   (user JWT)  -> {ok, stored}
// Needs app_secrets (or env) apple_siwa_key_p8, apple_siwa_key_id, apple_team_id. Without them it's a no-op.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { appleClientSecret, APPLE_CLIENT_ID } from "./apple.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Not signed in" }, 401);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "Not signed in" }, 401);
  const body = await req.json().catch(() => ({})) as { authorization_code?: unknown };
  const code = typeof body.authorization_code === "string" ? body.authorization_code.trim() : "";
  if (!code || code.length > 2000) return json({ error: "Missing authorization_code" }, 400);

  const secret = await appleClientSecret(admin);
  if (!secret) { console.log("siwa-token: Apple key not configured, skipping"); return json({ ok: true, stored: false }); }
  const res = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: APPLE_CLIENT_ID, client_secret: secret, code, grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => { console.log("siwa-token: fetch failed", String(e)); return null; });
  if (!res?.ok) { console.log("siwa-token: exchange failed", res?.status, await res?.text().catch(() => "")); return json({ ok: true, stored: false }); }
  const t = await res.json() as { refresh_token?: string; id_token?: string };
  if (!t.refresh_token) return json({ ok: true, stored: false });
  // Only keep a token for this caller's own Apple identity: a code minted for another Apple ID must not be stored on
  // this account (its delete would then revoke someone else's grant). The id_token came straight from Apple over TLS.
  const appleSub = (u.user.identities ?? []).find((i) => i.provider === "apple")?.identity_data?.sub as string | undefined;
  let tokenSub: string | undefined;
  try { tokenSub = JSON.parse(atob((t.id_token ?? "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch { tokenSub = undefined; }
  if (!appleSub || !tokenSub || tokenSub !== appleSub) { console.log("siwa-token: id_token sub doesn't match the caller's Apple identity"); return json({ ok: true, stored: false }); }
  const { error } = await admin.from("apple_siwa_tokens").upsert({ user_id: u.user.id, refresh_token: t.refresh_token, updated_at: new Date().toISOString() });
  if (error) { console.log("siwa-token: store failed", error.message); return json({ ok: true, stored: false }); }
  return json({ ok: true, stored: true });
});
