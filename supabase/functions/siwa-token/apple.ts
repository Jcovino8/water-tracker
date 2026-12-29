// Shared Sign in with Apple helpers (copied into delete-account/apple.ts; keep both in sync).
// deno-lint-ignore-file no-explicit-any
export const APPLE_CLIENT_ID = "com.fathom.hydration";

async function secretOf(admin: any, key: string) {
  const env = Deno.env.get(key.toUpperCase());
  if (env) return env;
  const { data } = await admin.from("app_secrets").select("value").eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? "";
}
const b64url = (b: Uint8Array | string) => {
  const s = typeof b === "string" ? btoa(b) : btoa(String.fromCharCode(...b));
  return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** ES256 client_secret JWT for Apple's token/revoke endpoints, or "" if the key isn't configured. */
export async function appleClientSecret(admin: any): Promise<string> {
  const [p8, kid, team] = await Promise.all([secretOf(admin, "apple_siwa_key_p8"), secretOf(admin, "apple_siwa_key_id"), secretOf(admin, "apple_team_id")]);
  if (!p8 || !kid || !team) return "";
  try {
    const der = Uint8Array.from(atob(p8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "ES256", kid }));
    const claims = b64url(JSON.stringify({ iss: team, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: APPLE_CLIENT_ID }));
    // WebCrypto ECDSA returns raw r||s, which is exactly JOSE's ES256 signature format.
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${claims}`)));
    return `${head}.${claims}.${b64url(sig)}`;
  } catch (e) {
    console.log("apple: bad key", String(e));
    return "";
  }
}
