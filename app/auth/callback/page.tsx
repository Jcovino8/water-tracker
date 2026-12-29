
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui";
import { safePath } from "@/lib/safe-path";
import { clearRecoveryOnly, markRecoveryOnly } from "@/lib/recovery-guard";

// Shown instead of raw provider errors. The usual cause is opening an email link in a different browser
// than the one that asked for it; the email is still confirmed in that case, so point people to log in.
const LINK_FAILED = "We couldn't finish signing you in with this link. If you just confirmed your email, you're all set: log in with your email and password. Otherwise request a new link from the login page.";

/** Unverified JWT payload. Only used to compare with what the server validates in setSession. */
function jwtClaims(token: string): { sub?: string; amr?: { method: string }[] } | null {
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)));
  } catch { return null; }
}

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
        clearRecoveryOnly();
      } else {
        // Fragment tokens are otherwise never adopted (0126): anyone can craft that link to sign the visitor into
        // their own account. The one exception is a password-reset link (sent by recoverySupabase so it works in any
        // browser): type=recovery, headed to /reset-password, never over a different signed-in user, and the
        // server-validated session must come from an emailed link (amr recovery/otp). /reset-password names the account.
        const hadTokens = hashParams.has("access_token") || hashParams.has("refresh_token");
        const accessToken = hashParams.get("access_token") ?? "", refreshToken = hashParams.get("refresh_token") ?? "";
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        const recovery = hashParams.get("type") === "recovery" && queryParams.get("next") === "/reset-password" && !!accessToken && !!refreshToken;
        if (!recovery) {
          setMessage(
            hadTokens
              ? LINK_FAILED
              : "This sign-in link is invalid or has expired. Log in, or request a new link from the login page.",
          );
          return;
        }
        const linkSub = jwtClaims(accessToken)?.sub;
        const { data: { session: current } } = await browserSupabase.auth.getSession();
        if (current && current.user.id !== linkSub) {
          setMessage("This reset link is for a different account than the one signed in here. Log out first, then open the link again.");
          return;
        }
        const { data, error } = await browserSupabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        const amr = jwtClaims(data.session?.access_token ?? "")?.amr ?? [];
        if (error || !data.session || data.session.user.id !== linkSub || !amr.some((m) => m.method === "recovery" || m.method === "otp")) {
          if (data.session && !current) await browserSupabase.auth.signOut({ scope: "local" });
          setMessage(error ? "This link has expired or was already used. Log in, or request a new link from the login page." : LINK_FAILED);
          return;
        }
        // Adopted into a browser with no session: only /reset-password may use it until the reset is done (0133).
        if (!current) markRecoveryOnly(data.session.user.id);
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
