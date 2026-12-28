"use client";

import { track } from "@/lib/analytics";
import { FormEvent, use, useEffect, useMemo, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { hasSeenOnboarding, readSignupProfile } from "@/lib/onboarding";
import { defaultGoalOz } from "@/lib/tally";
import { FathomMark } from "@/components/fathom-logo";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Button, Field, Icon, Notice, Segmented } from "@/components/ui";
import { Moji } from "@/components/tallymoji";
import { AvatarPicker } from "@/components/avatar-picker";
import { BottleSizePicker, validBottle } from "@/components/bottle-size";
import { stashPendingAvatar } from "@/lib/avatar";

type AuthMode = "login" | "signup";

const genderOptions = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "nonbinary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

function normalizeUsername(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24);
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const initialMode: AuthMode = use(searchParams).mode === "signup" ? "signup" : "login";
  const nextParam = use(searchParams).next;
  // Only allow same-site relative paths to avoid open redirects.
  const nextPath =
    typeof nextParam === "string" && nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.includes("\\")
      ? nextParam
      : "/";
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [gender, setGender] = useState("prefer_not_to_say");
  const [heightFeet, setHeightFeet] = useState("");
  const [heightInches, setHeightInches] = useState("");
  const [weightLbs, setWeightLbs] = useState("");
  const [bottleSize, setBottleSize] = useState("");
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  // Answers from /get-started. When present, sign-up only asks for login details.
  const [hasProfile, setHasProfile] = useState(false);
  useEffect(() => {
    const p = readSignupProfile();
    if (!p) {
      if (initialMode === "signup") router.replace(hasSeenOnboarding() ? "/get-started" : "/welcome");
      return;
    }
    /* eslint-disable react-hooks/set-state-in-effect -- one-time hydrate from localStorage */
    setDisplayName(p.name); setGender(p.gender || "prefer_not_to_say"); setHeightFeet(p.heightFeet);
    setHeightInches(p.heightInches || "0"); setWeightLbs(p.weightLbs); setBottleSize(p.bottleSize); setHasProfile(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initialMode, router]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    const {
      data: { subscription },
    } = browserSupabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted || !session) {
        return;
      }

      if (event === "PASSWORD_RECOVERY") {
        window.location.replace("/reset-password");
        return;
      }

      if (event === "SIGNED_IN") {
        window.location.replace(nextPath);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [nextPath]);

  const normalizedUsername = useMemo(
    () => normalizeUsername(username),
    [username],
  );

  const [usernameCheck, setUsernameCheck] = useState<{
    username: string;
    result: "available" | "taken" | "unknown";
  } | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState("");

  const usernameIsValid = USERNAME_PATTERN.test(normalizedUsername);

  // If the availability check itself fails ("unknown"), don't block sign-up;
  // the database still guarantees uniqueness.
  const usernameStatus: "idle" | "checking" | "available" | "taken" | "invalid" =
    !normalizedUsername
      ? "idle"
      : !usernameIsValid
        ? "invalid"
        : usernameCheck?.username !== normalizedUsername
          ? "checking"
          : usernameCheck.result === "unknown"
            ? "idle"
            : usernameCheck.result;

  useEffect(() => {
    if (!usernameIsValid) return;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      const { data, error } = await browserSupabase.rpc("is_username_available", {
        candidate: normalizedUsername,
      });

      if (cancelled) return;

      setUsernameCheck({
        username: normalizedUsername,
        result: error ? "unknown" : data ? "available" : "taken",
      });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedUsername, usernameIsValid]);

  async function resendConfirmation() {
    setMessage("");
    setErrorMessage("");

    const { error } = await browserSupabase.auth.resend({
      type: "signup",
      email: unconfirmedEmail,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setMessage(`Confirmation email re-sent to ${unconfirmedEmail}.`);
  }

  const parsedFeet = Number(heightFeet);
  const parsedInches = Number(heightInches);
  const parsedWeight = Number(weightLbs);

  const totalHeightInches =
    Number.isFinite(parsedFeet) && Number.isFinite(parsedInches)
      ? parsedFeet * 12 + parsedInches
      : NaN;

  const signupPasswordIsValid = signupPassword.length >= 8;
  const signupPasswordsMatch =
    signupPassword.length > 0 &&
    confirmPassword.length > 0 &&
    signupPassword === confirmPassword;

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSubmitting(true);
    setMessage("");
    setErrorMessage("");

    const { error } = await browserSupabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });

    if (error) {
      if (error.code === "email_not_confirmed") {
        setUnconfirmedEmail(loginEmail.trim());
        setErrorMessage("Please confirm your email before logging in.");
      } else {
        setErrorMessage(error.message);
      }
      setIsSubmitting(false);
      return;
    }

    track("logged_in");
    window.location.replace(nextPath);
  }

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSubmitting(true);
    setMessage("");
    setErrorMessage("");

    if (!displayName.trim()) {
      setErrorMessage("Please enter your name.");
      setIsSubmitting(false);
      return;
    }

    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setErrorMessage("Usernames need 3-24 letters, numbers, or underscores.");
      setIsSubmitting(false);
      return;
    }

    if (usernameStatus === "taken") {
      setErrorMessage("That username is taken. Please choose another.");
      setIsSubmitting(false);
      return;
    }

    if (!signupPasswordIsValid) {
      setErrorMessage("Password must be at least 8 characters.");
      setIsSubmitting(false);
      return;
    }

    if (!signupPasswordsMatch) {
      setErrorMessage("Passwords do not match.");
      setIsSubmitting(false);
      return;
    }

    if (
      !Number.isFinite(totalHeightInches) ||
      parsedFeet < 3 ||
      parsedFeet > 8 ||
      parsedInches < 0 ||
      parsedInches > 11
    ) {
      setErrorMessage("Enter a valid height.");
      setIsSubmitting(false);
      return;
    }

    if (!Number.isFinite(parsedWeight) || parsedWeight < 60 || parsedWeight > 700) {
      setErrorMessage("Enter a valid weight in pounds.");
      setIsSubmitting(false);
      return;
    }

    if (!validBottle(bottleSize)) {
      setErrorMessage("Pick your bottle size so your Fathom tag logs the right amount.");
      setIsSubmitting(false);
      return;
    }

    // Uploaded automatically on first sign-in (see AppShell), since confirmation-required
    // sign-ups have no session yet.
    if (avatarBlob) await stashPendingAvatar(avatarBlob, signupEmail);

    const { data, error } = await browserSupabase.auth.signUp({
      email: signupEmail.trim(),
      password: signupPassword,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          display_name: displayName.trim(),
          username: normalizedUsername,
          gender,
          height_inches: Number(totalHeightInches.toFixed(2)),
          weight_lbs: Number(parsedWeight.toFixed(2)),
          bottle_size_oz: Math.round(Number(bottleSize)),
        },
      },
    });

    if (error) {
      setErrorMessage(error.message);
      setIsSubmitting(false);
      return;
    }

    track("signed_up", { gender: gender || null, bottle_oz: Math.round(Number(bottleSize)), confirmed: !!data.session });
    if (data.session) {
      window.location.replace(nextPath);
      return;
    }

    // With email confirmation on, Supabase returns a user with no identities
    // (and sends no email) when the address is already registered.
    if (data.user && data.user.identities?.length === 0) {
      setErrorMessage("An account with this email already exists. Log in instead.");
      setMode("login");
      setLoginEmail(signupEmail.trim());
      setIsSubmitting(false);
      return;
    }

    setUnconfirmedEmail(signupEmail.trim());
    setMessage(
      `Account created. We sent a confirmation link to ${signupEmail.trim()}. Open it to finish signing up.`,
    );
    setMode("login");
    setLoginEmail(signupEmail.trim());
    setLoginPassword("");
    setIsSubmitting(false);
  }

  async function sendReset() {
    setMessage("");
    setErrorMessage("");
    const email = loginEmail.trim();
    if (!email) {
      setErrorMessage("Enter your email first, then tap Forgot password.");
      return;
    }
    const { error } = await browserSupabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setMessage("Password reset link sent. Check your email.");
  }

  function switchMode(next: AuthMode) {
    if (next === "signup" && !hasProfile) {
      router.push(hasSeenOnboarding() ? "/get-started" : "/welcome");
      return;
    }
    setMode(next);
    setMessage("");
    setErrorMessage("");
  }

  const recommendedGoal = hasProfile || gender === "male" || gender === "female"
    ? defaultGoalOz(gender, Number(heightFeet) * 12 + Number(heightInches || 0) || null, Number(weightLbs) || null)
    : null;
  const usernameHint =
    usernameStatus === "available" ? <span className="text-good">@{normalizedUsername} is available</span>
      : usernameStatus === "checking" ? "Checking…"
        : "3–24 letters, numbers, or underscores. Friends find you by this.";

  return (
    <main className="relative min-h-dvh overflow-hidden text-ink">
      {/* Lifestyle backdrop (placeholder until the product shoot): on-the-go bottle, no faces. */}
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <Image src="/bg-lake-v2.jpg" alt="" fill priority sizes="100vw" className="object-cover object-top" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(243,239,248,0.55)_0%,rgba(243,239,248,0.25)_40%,rgba(243,239,248,0.6)_75%,rgba(243,239,248,0.85)_100%)]" />
      </div>
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(47,211,240,0.18),transparent_65%)]" />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-6 pb-10 pt-[max(env(safe-area-inset-top),48px)]">
        <div className="flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-[20px] border border-white/70 bg-white/80 shadow-[0_10px_40px_rgba(58,127,179,0.28)] backdrop-blur">
            <FathomMark size={44} color="var(--hydro)" />
          </span>
          <h1 className="num mt-5 text-[44px] font-bold uppercase leading-none tracking-[0.08em]">Fathom</h1>
          <p className="mt-2 text-[15px] text-ink-2">{mode === "login" ? "Welcome back. Let's get you hydrated." : "Create your account in under a minute."}</p>
        </div>

        <Segmented className="mt-8" value={mode} onChange={switchMode} options={[{ value: "login", label: "Log in" }, { value: "signup", label: "Sign up" }]} />

        <div className="mt-6 space-y-3">
          {errorMessage && <Notice>{errorMessage}</Notice>}
          {message && <Notice tone="good">{message}</Notice>}
          {unconfirmedEmail && (
            <button type="button" onClick={resendConfirmation} className="text-[14px] font-medium text-hydro">Resend confirmation email</button>
          )}
        </div>

        <div className="mt-4 space-y-3">
          <OAuthButton provider="apple" nextPath={nextPath} onError={setErrorMessage} />
          <OAuthButton provider="google" nextPath={nextPath} onError={setErrorMessage} />
          <div className="flex items-center gap-3 pt-1 text-[12px] uppercase tracking-wider text-ink-3"><span className="h-px flex-1 bg-ink/10" />or with email<span className="h-px flex-1 bg-ink/10" /></div>
        </div>

        {mode === "login" ? (
          <form className="mt-4 space-y-4" onSubmit={handleLogin}>
            <Field label="Email" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
            <PasswordField label="Password" value={loginPassword} onChange={setLoginPassword} autoComplete="current-password" />
            <div className="flex justify-end">
              <button type="button" onClick={sendReset} className="text-[14px] font-medium text-ink-2 hover:text-ink">Forgot password?</button>
            </div>
            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Log in</Button>
          </form>
        ) : (
          <form className="mt-4 space-y-4" onSubmit={handleSignup}>
            <div className="flex flex-col items-center gap-2 pb-2">
              <AvatarPicker name={displayName} url={avatarPreview} size={96} onError={setErrorMessage}
                onPick={(blob, preview) => { setAvatarBlob(blob); setAvatarPreview(preview); }} />
              <span className="text-[13px] text-ink-3">{avatarPreview ? "Looking good" : "Add a profile photo (optional)"}</span>
            </div>
            {hasProfile && (
              <div className="flex items-center justify-between rounded-[18px] border border-hydro/30 bg-hydro/[0.06] px-4 py-3">
                <p className="text-[14px] text-ink-2"><span className="font-semibold text-ink">{displayName}</span> · goal <span className="num font-bold text-ink">{recommendedGoal} oz</span> · {bottleSize} oz bottle</p>
                <Link href="/get-started" className="text-[13px] font-semibold text-hydro">Edit</Link>
              </div>
            )}
            {!hasProfile && <Field label="Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" required placeholder="Jordan Smith" />}
            <Field label="Username" value={username} onChange={(e) => setUsername(normalizeUsername(e.target.value))} autoCapitalize="off" autoCorrect="off" required placeholder="jordan_smith"
              error={usernameStatus === "taken" ? "That username is taken." : usernameStatus === "invalid" ? "Use 3–24 letters, numbers, or underscores." : undefined}
              hint={usernameHint} />
            <Field label="Email" type="email" value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
            <PasswordField label="Password" value={signupPassword} onChange={setSignupPassword} autoComplete="new-password"
              error={signupPassword && !signupPasswordIsValid ? "At least 8 characters." : undefined} />
            <PasswordField label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password"
              error={confirmPassword && !signupPasswordsMatch ? "Passwords don't match." : undefined} />

            {!hasProfile && <>
            <div className="rounded-[20px] border border-hydro/30 bg-hydro/[0.05] p-4">
              <div className="flex items-start gap-3">
                <Moji name="bottle" size={32} />
                <div>
                  <p className="text-[15px] font-semibold">Your bottle</p>
                  <p className="mt-0.5 text-[13px] text-ink-3">Your Fathom tag logs one full bottle every time you tap it. You can change this any time.</p>
                </div>
              </div>
              <div className="mt-4"><BottleSizePicker value={bottleSize} onChange={setBottleSize} /></div>
            </div>

            <div className="rounded-[20px] border border-line bg-surface p-4">
              <p className="text-[15px] font-semibold">Personalize your goal</p>
              <p className="mt-0.5 text-[13px] text-ink-3">We use this to recommend a daily target. Only you can see it.</p>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <Field label="Height ft" type="number" inputMode="numeric" value={heightFeet} onChange={(e) => setHeightFeet(e.target.value)} placeholder="5" required />
                <Field label="in" type="number" inputMode="numeric" value={heightInches} onChange={(e) => setHeightInches(e.target.value)} placeholder="10" required />
                <Field label="Weight lb" type="number" inputMode="decimal" value={weightLbs} onChange={(e) => setWeightLbs(e.target.value)} placeholder="170" required />
              </div>
              <div className="mt-4">
                <span className="caps mb-2 block text-[11px] text-ink-2">Gender</span>
                <div className="flex flex-wrap gap-2">
                  {genderOptions.map((g) => (
                    <button key={g.value} type="button" onClick={() => setGender(g.value)}
                      className={`h-9 rounded-full border px-3.5 text-[13px] font-medium transition ${gender === g.value ? "border-ink bg-ink text-white" : "border-line text-ink-2"}`}>
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              {recommendedGoal && (
                <p className="mt-4 flex items-center gap-2 text-[14px] text-ink-2">
                  <Icon name="target" size={16} className="text-hydro" /> Suggested goal: <span className="num text-[17px] font-bold text-ink">{recommendedGoal} oz</span>
                </p>
              )}
            </div>
            </>}

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Create account</Button>
            <p className="text-center text-[12px] text-ink-3">We&apos;ll email you a link to confirm your address.</p>
          </form>
        )}

        <Link href="/welcome" className="mt-8 text-center text-[14px] text-ink-3 hover:text-ink-2">New here? See how Fathom works</Link>
      </div>
    </main>
  );
}

function PasswordField({ label, value, onChange, autoComplete, error }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; error?: string }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required error={error}
      right={<button type="button" onClick={() => setShow((s) => !s)} className="ml-2 text-[13px] font-medium text-ink-3">{show ? "Hide" : "Show"}</button>} />
  );
}

function OAuthButton({ provider, nextPath, onError }: { provider: "google" | "apple"; nextPath: string; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    track("logged_in", { method: provider });
    const { error } = await browserSupabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}` },
    });
    if (error) { setBusy(false); onError(error.message.includes("not enabled") ? `${provider === "google" ? "Google" : "Apple"} sign-in isn't turned on yet.` : error.message); }
  }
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
