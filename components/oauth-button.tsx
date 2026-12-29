"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { isNative, nativeAppleSignIn, nativeOAuth } from "@/lib/native";
import { browserSupabase, supabaseUrl, supabasePublishableKey } from "@/lib/supabase-browser";
import { authErrorText } from "@/lib/errors";

// Which social providers are switched on in Supabase. Buttons stay hidden until enabled (no "coming soon"),
// and Google only shows when Apple does too (App Store guideline 4.8).
let providersP: Promise<Record<string, boolean>> | null = null;
function enabledProviders() {
  providersP ??= fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabasePublishableKey } })
    .then((r) => r.json()).then((c: { external?: Record<string, boolean> }) => c.external ?? {}).catch(() => ({}));
  return providersP;
}

/** Whether any social sign-in button will show: null while loading. Lets callers lead with email when none will. */
export function useSocialSignIn() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    enabledProviders().then((e) => { if (live) setOn(!!e.apple); });
    return () => { live = false; };
  }, []);
  return on;
}

export function OAuthButton({ provider, nextPath, onError, onStart }: { provider: "google" | "apple"; nextPath: string; onError: (m: string) => void; onStart?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    enabledProviders().then((e) => { if (live) setOn(!!e.apple && (provider === "apple" || !!e[provider])); });
    return () => { live = false; };
  }, [provider]);
  async function go() {
    setBusy(true);
    onStart?.();
    track("logged_in", { method: provider });
    if (isNative()) {
      const r = provider === "apple" ? await nativeAppleSignIn() : await nativeOAuth(provider, nextPath);
      setBusy(false);
      if (r.error) onError(r.error);
      else if (provider === "apple") window.location.replace(nextPath);
      return;
    }
    const { error } = await browserSupabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}` },
    });
    if (error) { setBusy(false); onError(authErrorText(error)); }
  }
  if (!on) return null;
  const apple = provider === "apple";
  return (
    <button type="button" onClick={go} disabled={busy}
      className={`flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[16px] text-[16px] font-semibold transition active:scale-[0.99] disabled:opacity-60 ${apple ? "bg-black text-white" : "border border-line bg-white text-ink"}`}>
      {apple ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.42-3.66zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"/></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.5 5.5 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.92l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.28a12 12 0 0 0 0 10.76z"/><path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.58 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.62l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z"/></svg>
      )}
      Continue with {apple ? "Apple" : "Google"}
    </button>
  );
}
