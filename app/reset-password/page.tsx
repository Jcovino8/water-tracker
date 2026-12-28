"use client";

import { FormEvent, useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { AuthFrame } from "@/components/auth-frame";
import { Button, Field, Notice } from "@/components/ui";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isCheckingSession, setIsCheckingSession] = useState(true);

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

    setIsSubmitting(true);

    const { error } = await browserSupabase.auth.updateUser({
      password,
    });

    if (error) {
      setErrorMessage(error.message);
      setIsSubmitting(false);
      return;
    }

    setMessage("Password updated. You can now log in with your new password.");
    setPassword("");
    setConfirmPassword("");
    setIsSubmitting(false);

    window.setTimeout(() => {
      window.location.replace("/login");
    }, 1500);
  }

  if (isCheckingSession) {
    return <AuthFrame title="One sec" subtitle="Checking your password-reset link…" />;
  }

  return (
    <AuthFrame title="New password" subtitle="Choose a password with at least 8 characters.">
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
