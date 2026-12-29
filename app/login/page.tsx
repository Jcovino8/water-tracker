"use client";

// Log in only. New accounts are created at the end of onboarding (/get-started).

import { FormEvent, use, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";
import { browserSupabase, recoverySupabase } from "@/lib/supabase-browser";
import { FathomMark } from "@/components/fathom-logo";
import { Button, Field, Icon, Notice } from "@/components/ui";
import { AnimatePresence, motion } from "motion/react";
import { OAuthButton } from "@/components/oauth-button";
import { markOnboardingSeen } from "@/lib/onboarding";
import { safePath } from "@/lib/safe-path";
import { authErrorText } from "@/lib/errors";

export default function LoginPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = use(searchParams);
  const nextParam = params.next;
  // Only same-site relative paths, to avoid open redirects.
  const nextPath = safePath(typeof nextParam === "string" ? nextParam : null, "/");
  const router = useRouter();

  const [email, setEmail] = useState(typeof params.email === "string" ? params.email.slice(0, 254) : "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState("");

  useEffect(() => { markOnboardingSeen(); }, []);

  // Old sign-up links go to onboarding now.
  useEffect(() => { if (params.mode === "signup") router.replace("/get-started"); }, [params.mode, router]);

  useEffect(() => {
    const { data: { subscription } } = browserSupabase.auth.onAuthStateChange((event, session) => {
      if (!session) return;
      if (event === "PASSWORD_RECOVERY") window.location.replace("/reset-password");
      // Already signed in (INITIAL_SESSION) or just signed in: skip the form.
      else if (event === "SIGNED_IN" || event === "INITIAL_SESSION") window.location.replace(nextPath);
    });
    return () => subscription.unsubscribe();
  }, [nextPath]);

  const [stage, setStage] = useState<"choose" | "email" | "password">("choose");
  function toPassword(e: FormEvent) {
    e.preventDefault();
    reset();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Enter a valid email."); return; }
    setStage("password");
  }
  const reset = () => { setMessage(""); setError(""); };
  const mailError = (err: { status?: number; code?: string; message: string }) =>
    err.status === 429 || /rate_limit/.test(err.code ?? "") || /security purposes/i.test(err.message) ? "We just sent you an email. Wait a minute before asking for another." : authErrorText(err);

  async function login(e: FormEvent) {
    e.preventDefault();
    reset(); setBusy(true);
    const { error: err } = await browserSupabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setBusy(false);
      if (err.code === "email_not_confirmed") { setUnconfirmed(email.trim()); setError("Confirm your email first. Check your inbox for the link."); }
      else if (err.code === "invalid_credentials" || /invalid login/i.test(err.message)) setError("That email and password don't match.");
      else setError(authErrorText(err));
      return;
    }
    track("logged_in");
    window.location.replace(nextPath);
  }

  const [mailing, setMailing] = useState(false);
  async function forgot() {
    if (mailing) return;
    reset();
    if (!email.trim()) { setError("Enter your email, then tap Forgot password."); return; }
    setMailing(true);
    const { error: err } = await recoverySupabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
    setMailing(false);
    if (err) setError(mailError(err)); else setMessage(`Reset link sent to ${email.trim()}.`);
  }

  async function resend() {
    if (mailing) return;
    reset();
    setMailing(true);
    const { error: err } = await browserSupabase.auth.resend({ type: "signup", email: unconfirmed, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
    setMailing(false);
    if (err) setError(mailError(err)); else setMessage(`Confirmation link re-sent to ${unconfirmed}.`);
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
          <p className="mt-1.5 text-[0.9375rem] text-ink-2">Log in to keep your streak going.</p>
        </div>

        <div className="mt-auto space-y-3 pt-10">
          <OAuthButton provider="apple" nextPath={nextPath} onError={setError} />
          <OAuthButton provider="google" nextPath={nextPath} onError={setError} />

          {stage === "choose" && error && <Notice>{error}</Notice>}
          <AnimatePresence initial={false} mode="wait">
            {stage === "choose" ? (
              <motion.button key="choose" type="button" onClick={() => setStage("email")}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
                className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[16px] border border-white/70 bg-white/60 text-[1rem] font-semibold text-ink backdrop-blur transition active:scale-[0.99]">
                Continue with email <Icon name="chevron" size={16} className="rotate-90 opacity-50" />
              </motion.button>
            ) : (
              <motion.form key="form" className="space-y-3 overflow-hidden" onSubmit={stage === "email" ? toPassword : login}
                initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}>
                {stage === "email" ? (
                  <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus required placeholder="you@example.com" />
                ) : (
                  <>
                    <div className="flex items-center justify-between rounded-[14px] bg-white/60 px-4 py-3 text-[0.9375rem] backdrop-blur">
                      <span className="truncate font-medium">{email.trim()}</span>
                      <button type="button" onClick={() => { reset(); setPassword(""); setStage("email"); }} className="ml-3 shrink-0 text-[0.875rem] font-semibold text-hydro">Change</button>
                    </div>
                    <Field label="Password" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus required
                      right={<button type="button" onClick={() => setShowPw((v) => !v)} className="ml-2 text-[0.8125rem] font-medium text-ink-3">{showPw ? "Hide" : "Show"}</button>} />
                  </>
                )}
                {error && <Notice>{error}</Notice>}
                {message && <Notice tone="good">{message}</Notice>}
                {unconfirmed && <button type="button" onClick={resend} disabled={mailing} aria-busy={mailing || undefined} className="text-[0.875rem] font-medium text-hydro disabled:opacity-60">{mailing ? "Sending…" : "Resend confirmation link"}</button>}
                <Button type="submit" size="lg" className="w-full" loading={busy}>{stage === "email" ? "Continue" : "Log in"}</Button>
                {stage === "password" && <button type="button" onClick={forgot} disabled={mailing} aria-busy={mailing || undefined} className="w-full py-1 text-center text-[0.875rem] font-medium text-ink-2 disabled:opacity-60">{mailing ? "Sending…" : "Forgot password?"}</button>}
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        <p className="mt-8 text-center text-[0.9375rem] text-ink-2">New to Fathom? <Link href="/get-started" className="font-semibold text-hydro">Get started</Link></p>
      </div>
    </main>
  );
}
