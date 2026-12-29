"use client";

import { FormEvent, useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button, Field, Notice } from "@/components/ui";
import { authErrorText } from "@/lib/errors";
import { clearRecoveryOnly } from "@/lib/recovery-guard";

/** Shared App Review demo logins: their password is locked server-side too (demo_credentials_lock). */
const DEMO_EMAILS = ["appreview@fathom.app", "sam.demo@fathom.app", "priya.demo@fathom.app", "marcus.demo@fathom.app"];
/** How long after opening a reset link the new password can be set. */
const RECOVERY_WINDOW_S = 30 * 60;

/** True only for a session created from an emailed link (reset, or a confirmation link) in the last 30 minutes,
 *  so an unlocked phone with a normal signed-in session can't be used to change the password. */
function isRecentRecoverySession(accessToken: string) {
  try {
    const b64 = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { amr?: { method: string; timestamp: number }[] };
    const now = Date.now() / 1000;
    return (claims.amr ?? []).some((a) => (a.method === "otp" || a.method === "recovery") && now - a.timestamp < RECOVERY_WINDOW_S);
  } catch { return false; }
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [blocked, setBlocked] = useState<"" | "demo" | "no-link">("");
  const [account, setAccount] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function checkRecoverySession() {
      const {
        data: { session },
      } = await browserSupabase.auth.getSession();

      if (!session) {
        window.location.replace("/login");
        return;
      }

      if (isMounted) {
        const email = session.user.email?.toLowerCase() ?? "";
        setAccount(session.user.email ?? "");
        if (DEMO_EMAILS.includes(email)) setBlocked("demo");
        else if (!isRecentRecoverySession(session.access_token)) setBlocked("no-link");
        setIsCheckingSession(false);
      }
    }

    void checkRecoverySession();

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setErrorMessage("");

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    if (blocked) return;
    setIsSubmitting(true);

    const { error } = await browserSupabase.auth.updateUser({
      password,
    });

    if (error) {
      // The server only accepts a change soon after a reset email (0098), so a stale link fails as a storage error.
      setErrorMessage(/password storage/i.test(error.message) ? "This reset link has expired. Request a new one from the login page." : authErrorText(error));
      setIsSubmitting(false);
      return;
    }

    clearRecoveryOnly();
    setMessage("Password updated. Taking you to the app…");
    setPassword("");
    setConfirmPassword("");
    setIsSubmitting(false);

    window.setTimeout(() => {
      window.location.replace("/");
    }, 1500);
  }

  if (isCheckingSession) {
    return <AuthFrame title="One sec" subtitle="Checking your password-reset link…" />;
  }

  if (blocked) {
    return (
      <AuthFrame title="Reset link needed" subtitle={blocked === "demo"
        ? "The demo account's password can't be changed."
        : "To change your password, sign out, tap Forgot password on the sign-in screen, and open the link we email you within 30 minutes."}>
        <Button size="lg" className="w-full" onClick={() => window.location.replace("/profile")}>Back to Profile</Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="New password" subtitle={account ? `For ${account}. Choose a password with at least 8 characters.` : "Choose a password with at least 8 characters."}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {errorMessage && <Notice>{errorMessage}</Notice>}
        {message && <Notice tone="good">{message}</Notice>}
        <Field label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
        <Field label="Confirm password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Update password</Button>
      </form>
    </AuthFrame>
  );
}
