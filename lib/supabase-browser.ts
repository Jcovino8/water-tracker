import { createClient } from "@supabase/supabase-js";

export const supabaseUrl: string = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabasePublishableKey: string =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

if (!supabaseUrl) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL.");
}

if (!supabasePublishableKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY.",
  );
}

// PKCE only, and no automatic session pickup from the URL (0126). The implicit default let any page with
// #access_token=...&refresh_token=... silently swap the signed-in user into someone else's account (login CSRF).
// With PKCE, a ?code= only works in the browser that holds its code_verifier; /auth/callback and the native
// OAuth return exchange it explicitly.
export const browserSupabase = createClient(
  supabaseUrl,
  supabasePublishableKey,
  { auth: { flowType: "pkce", detectSessionInUrl: false } },
);

/** Password reset only (0126 follow-up). A PKCE reset link works only in the browser that asked for it, but the
 *  iOS app's WebView sends the email and Safari opens it, and people open mail on other devices. This client stores
 *  nothing and only sends /recover; the emailed link returns #access_token...&type=recovery, which /auth/callback
 *  accepts under strict conditions (recovery-only, server-validated, never over a different signed-in user). */
export const recoverySupabase = createClient(
  supabaseUrl,
  supabasePublishableKey,
  { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sb-recovery-unused" } },
);