"use client";

// Log in only. New accounts are created at the end of onboarding (/get-started).

import { FormEvent, use, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";
import { browserSupabase } from "@/lib/supabase-browser";
import { FathomMark } from "@/components/fathom-logo";
import { Button, Field, Notice } from "@/components/ui";
import { OAuthButton } from "@/components/oauth-button";

export default function LoginPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = use(searchParams);
  const nextParam = params.next;
  // Only same-site relative paths, to avoid open redirects.
  const nextPath = typeof nextParam === "string" && nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.includes("\\") ? nextParam : "/";
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState("");

  // Old sign-up links go to onboarding now.
  useEffect(() => { if (params.mode === "signup") router.replace("/get-started"); }, [params.mode, router]);

  useEffect(() => {
    const { data: { subscription } } = browserSupabase.auth.onAuthStateChange((event, session) => {
      if (!session) return;
      if (event === "PASSWORD_RECOVERY") window.location.replace("/reset-password");
      else if (event === "SIGNED_IN") window.location.replace(nextPath);
    });
    return () => subscription.unsubscribe();
  }, [nextPath]);

  const reset = () => { setMessage(""); setError(""); };

  async function login(e: FormEvent) {
    e.preventDefault();
    reset(); setBusy(true);
    const { error: err } = await browserSupabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setBusy(false);
      if (err.code === "email_not_confirmed") { setUnconfirmed(email.trim()); setError("Confirm your email first. Check your inbox for the link."); }
      else if (err.code === "invalid_credentials" || /invalid login/i.test(err.message)) setError("That email and password don't match.");
      else setError(err.message);
      return;
    }
    track("logged_in");
    window.location.replace(nextPath);
  }

  async function forgot() {
    reset();
    if (!email.trim()) { setError("Enter your email, then tap Forgot password."); return; }
    const { error: err } = await browserSupabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
    if (err) setError(err.message); else setMessage(`Reset link sent to ${email.trim()}.`);
  }

  async function resend() {
    reset();
    const { error: err } = await browserSupabase.auth.resend({ type: "signup", email: unconfirmed, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
    if (err) setError(err.message); else setMessage(`Confirmation link re-sent to ${unconfirmed}.`);
  }

  return (
    <main className="relative min-h-dvh overflow-hidden text-ink">
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <Image src="/bg-lake-v2.jpg" alt="" fill priority sizes="100vw" className="object-cover object-top" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(243,239,248,0.35)_0%,rgba(243,239,248,0.2)_35%,rgba(243,239,248,0.8)_70%,rgba(243,239,248,0.95)_100%)]" />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),56px)]">
        <div className="flex flex-col items-center text-center">
          <span className="grid h-[72px] w-[72px] place-items-center rounded-[22px] border border-white/70 bg-white/85 shadow-[0_12px_40px_rgba(58,127,179,0.25)] backdrop-blur">
            <FathomMark size={46} color="var(--hydro)" />
          </span>
          <h1 className="mt-6 text-[32px] font-bold leading-tight">Welcome back</h1>
          <p className="mt-1.5 text-[15px] text-ink-2">Log in to keep your streak going.</p>
        </div>

        <div className="mt-auto space-y-3 pt-10">
          <OAuthButton provider="apple" nextPath={nextPath} onError={setError} />
          <OAuthButton provider="google" nextPath={nextPath} onError={setError} />

          <div className="flex items-center gap-3 py-1 text-[13px] text-ink-3"><span className="h-px flex-1 bg-ink/10" />or<span className="h-px flex-1 bg-ink/10" /></div>

          <form className="space-y-3" onSubmit={login}>
            <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
            <Field label="Password" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required
              right={<button type="button" onClick={() => setShowPw((s) => !s)} className="ml-2 text-[13px] font-medium text-ink-3">{showPw ? "Hide" : "Show"}</button>} />
            {error && <Notice>{error}</Notice>}
            {message && <Notice tone="good">{message}</Notice>}
            {unconfirmed && <button type="button" onClick={resend} className="text-[14px] font-medium text-hydro">Resend confirmation link</button>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>Log in</Button>
            <button type="button" onClick={forgot} className="w-full py-1 text-center text-[14px] font-medium text-ink-2">Forgot password?</button>
          </form>
        </div>

        <p className="mt-8 text-center text-[15px] text-ink-2">New to Fathom? <Link href="/get-started" className="font-semibold text-hydro">Get started</Link></p>
      </div>
    </main>
  );
}
