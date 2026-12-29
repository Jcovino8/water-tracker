
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui";

// Shown instead of raw provider errors. The usual cause is opening an email link in a different browser
// than the one that asked for it; the email is still confirmed in that case, so point people to log in.
const LINK_FAILED = "We couldn't finish signing you in with this link. If you just confirmed your email, you're all set: log in with your email and password. Otherwise request a new link from the login page.";

/** Same-site relative paths only, to avoid open redirects. */
function safeNext(n: string | null) {
  return n && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/";
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Signing you in…");

  useEffect(() => {
    let cancelled = false;

    async function completeSignIn() {
      const queryParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(
        window.location.hash.startsWith("#")
          ? window.location.hash.slice(1)
          : window.location.hash,
      );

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
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (!accessToken || !refreshToken) {
          setMessage(
            "This sign-in link is invalid or has expired. Log in, or request a new link from the login page.",
          );
          return;
        }

        const { error } = await browserSupabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (error) {
          setMessage(LINK_FAILED);
          return;
        }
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
