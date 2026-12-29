
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui";
import { safePath } from "@/lib/safe-path";

// Shown instead of raw provider errors. The usual cause is opening an email link in a different browser
// than the one that asked for it; the email is still confirmed in that case, so point people to log in.
const LINK_FAILED = "We couldn't finish signing you in with this link. If you just confirmed your email, you're all set: log in with your email and password. Otherwise request a new link from the login page.";

/** Same-site relative paths only, to avoid open redirects. */
function safeNext(n: string | null) {
  return safePath(n, "/");
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Signing you in…");
  // The fragment is read once: it's stripped below, and a re-run of the effect must not lose what it held.
  const initialHash = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function completeSignIn() {
      const queryParams = new URLSearchParams(window.location.search);
      if (initialHash.current === null) initialHash.current = window.location.hash;
      const hashParams = new URLSearchParams(initialHash.current.replace(/^#/, ""));

      const authError =
        queryParams.get("error_description") ||
        hashParams.get("error_description");

      if (authError) {
        setMessage(/expired|invalid/i.test(authError) ? "This link has expired or was already used. Log in, or request a new link from the login page." : LINK_FAILED);
        return;
      }

      const code = queryParams.get("code");

      if (code) {
        const { error } =
          await browserSupabase.auth.exchangeCodeForSession(code);

        if (error) {
          setMessage(LINK_FAILED);
          return;
        }
      } else {
        // Tokens in the fragment are never adopted (0126): anyone could craft that link and sign the visitor
        // into their own account. Drop them from the address bar and history. An older implicit-style email
        // link still confirmed the email on Supabase's side, so LINK_FAILED points people to log in.
        const hadTokens = hashParams.has("access_token") || hashParams.has("refresh_token");
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        setMessage(
          hadTokens
            ? LINK_FAILED
            : "This sign-in link is invalid or has expired. Log in, or request a new link from the login page.",
        );
        return;
      }

      window.history.replaceState(
        {},
        document.title,
        window.location.pathname,
      );

      if (!cancelled) {
        const destination = safeNext(queryParams.get("next"));

        router.replace(destination);
      }
    }

    completeSignIn();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const pending = message === "Signing you in…";
  return (
    <AuthFrame title={pending ? "Signing in" : "Link problem"} subtitle={message}>
      {pending ? (
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" />
      ) : (
        <Button size="lg" className="w-full" onClick={() => router.replace("/login")}>Return to log in</Button>
      )}
    </AuthFrame>
  );
}
