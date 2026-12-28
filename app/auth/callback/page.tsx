
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui";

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
        setMessage(
          `${authError} Return to the login page and request a new sign-in link.`,
        );
        return;
      }

      const code = queryParams.get("code");

      if (code) {
        const { error } =
          await browserSupabase.auth.exchangeCodeForSession(code);

        if (error) {
          setMessage(
            `${error.message} Return to the login page and request a new sign-in link.`,
          );
          return;
        }
      } else {
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (!accessToken || !refreshToken) {
          setMessage(
            "This sign-in link is invalid or has expired. Return to the login page and request a new link.",
          );
          return;
        }

        const { error } = await browserSupabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (error) {
          setMessage(
            `${error.message} Return to the login page and request a new sign-in link.`,
          );
          return;
        }
      }

      window.history.replaceState(
        {},
        document.title,
        window.location.pathname,
      );

      if (!cancelled) {
        const destination =
          queryParams.get("next") === "/reset-password"
            ? "/reset-password"
            : "/";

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
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-hydro" />
      ) : (
        <Button size="lg" className="w-full" onClick={() => router.replace("/login")}>Return to log in</Button>
      )}
    </AuthFrame>
  );
}
