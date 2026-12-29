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