"use client";

// Onboarding before the account: three quick screens, then the personal goal with one-tap account creation
// right on that screen. Single-choice screens advance on tap; body stats come prefilled.
// Happy path from the video: Get my goal -> gender -> Continue -> bottle -> Continue with Apple (5 taps).

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { browserSupabase } from "@/lib/supabase-browser";
import { defaultGoalOz } from "@/lib/tally";
import { clearSignupProfile, markOnboardingSeen, readSignupProfile, saveSignupProfile, type SignupProfile } from "@/lib/onboarding";
import { FathomMark } from "@/components/fathom-logo";
import { Button, Field, haptic, Icon, Notice, Segmented, toast } from "@/components/ui";
import { defaultBodyUnits, inchesToCm, lbsToKg, cmToInches, kgToLbs, mlToOz, saveBodyUnits, validCm, validKg, validMl, ML_RANGE_COPY, type BodyUnits } from "@/lib/body-units";
import { Moji } from "@/components/tallymoji";
import { errorText } from "@/lib/tally";
import { isNative } from "@/lib/native";
import { BOTTLE_PRESETS, validBottle } from "@/components/bottle-size";
import { OAuthButton, useSocialSignIn } from "@/components/oauth-button";
import { authErrorText } from "@/lib/errors";
import { ageFrom, MIN_AGE, todayISO } from "@/lib/age";

const GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];
// Typical adult values, prefilled so most people just confirm.
const BODY: Record<string, [string, string, string]> = { male: ["5", "10", "175"], female: ["5", "4", "145"] };
const EMPTY: SignupProfile = { name: "", gender: "", birthDate: "", heightFeet: "", heightInches: "", weightLbs: "", bottleSize: "" };
const STEP_KEY = "fathom_signup_step";
const UNDERAGE_KEY = "fathom_signup_underage"; // this visit only; the birthday itself is never kept
const TITLES = ["Which best describes you?", "When's your birthday?", "Your height and weight", "Your everyday bottle", "Your daily goal"];
const SUBS = ["We use this to size your daily goal.", "Your age helps size your goal.", "This sizes your goal.", "Each tap of your Fathom tag logs one full bottle.", ""];

/** "0715199" -> "07 / 15 / 199" as you type. */
function maskBday(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join(" / ");
}
function bdayISO(v: string): string | null {
  const d = v.replace(/\D/g, "");
  if (d.length !== 8) return null;
  const m = +d.slice(0, 2), day = +d.slice(2, 4), y = +d.slice(4);
  const dt = new Date(y, m - 1, day);
  if (y < 1900 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== day) return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return iso > todayISO() ? null : iso;
}
const isoToBday = (iso: string) => { const [y, m, d] = iso.split("-"); return y && m && d ? `${m} / ${d} / ${y}` : ""; };

function usernameFrom(s: string) {
  const base = s.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18) || "fathom";
  return (base.length < 3 ? base + "_fan" : base) + Math.floor(100 + Math.random() * 900);
}

export default function GetStartedPage() {
  const [p, setP] = useState<SignupProfile>(EMPTY);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [error, setError] = useState("");
  const [customBottle, setCustomBottle] = useState(false);
  // Metric entry (0161): cm/kg and ml are input-only; answers are still kept in ft/in/lb and oz.
  const [units, setUnits] = useState<BodyUnits>("imperial");
  const [cm, setCm] = useState("");
  const [kg, setKg] = useState("");
  const [bottleUnit, setBottleUnit] = useState<"oz" | "ml">("oz");
  const [ml, setMl] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [underage, setUnderage] = useState(false);
  const [bday, setBday] = useState("");
  const [calculating, setCalculating] = useState(false);
  const calcTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const socialOn = useSocialSignIn();
  useEffect(() => {
    markOnboardingSeen();
    const u = defaultBodyUnits();
    setTimeout(() => { setUnits(u); if (u === "metric") setBottleUnit("ml"); }, 0);
    // Restore saved answers after mount (reading storage during render breaks hydration).
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from sessionStorage
      if (window.sessionStorage.getItem(UNDERAGE_KEY)) { setUnderage(true); return; }
    } catch { /* storage disabled */ }
    const saved = readSignupProfile();
    if (!saved) return;
    setP({ ...EMPTY, ...saved });
    if (saved.birthDate) setBday(isoToBday(saved.birthDate));
    // Coming back from Terms/Privacy (no back button in the iOS shell) returns to the same step.
    let last = 0;
    try { last = Number(window.sessionStorage.getItem(STEP_KEY)) || 0; } catch { /* storage disabled */ }
    if (last > 0 && last <= 4) setStep(saved.birthDate ? last : 1); // answers saved before birthdays were asked
  }, []);

  const feet = Number(p.heightFeet), inches = Number(p.heightInches || 0), weight = Number(p.weightLbs);
  const goal = defaultGoalOz(p.gender, feet * 12 + inches || null, weight || null, p.birthDate);
  const bottles = validBottle(p.bottleSize) ? Math.ceil(goal / Number(p.bottleSize)) : null;

  function go(to: number, next: SignupProfile = p) {
    saveSignupProfile(next);
    try { window.sessionStorage.setItem(STEP_KEY, String(to)); } catch { /* storage disabled */ }
    setError(""); setDir(to > step ? 1 : -1); setStep(to);
    // A short beat before the goal appears, so it feels worked out for you (it is).
    if (calcTimer.current) { clearTimeout(calcTimer.current); calcTimer.current = null; }
    if (to === 4 && step === 3) { setCalculating(true); calcTimer.current = setTimeout(() => { setCalculating(false); calcTimer.current = null; }, CALC_MS); }
    else setCalculating(false);
    if (to === 4) track("onboarding_completed", { goal_oz: goal });
  }
  function pickGender(g: string) {
    haptic(6);
    const [f, i, w] = BODY[g] ?? ["5", "7", "160"];
    const next = { ...p, gender: g, heightFeet: p.heightFeet || f, heightInches: p.heightInches || i, weightLbs: p.weightLbs || w };
    setP(next);
    if (units === "metric") metricFrom(next);
    if (step === 0) track("onboarding_started");
    setTimeout(() => go(1, next), 180);
  }
  // Metric fields mirror the stored imperial answers whenever they're shown, so switching converts instead of resetting.
  function metricFrom(src: SignupProfile) {
    const f = Number(src.heightFeet), i = Number(src.heightInches || 0), w = Number(src.weightLbs);
    if (f >= 3 && f <= 8) setCm(String(inchesToCm(f * 12 + i)));
    if (w >= 60 && w <= 700) setKg(String(lbsToKg(w)));
  }
  function switchUnits(u: BodyUnits) {
    if (u === units) return;
    if (u === "metric") metricFrom(p);
    else {
      // Keep the raw text when it's invalid; convert only valid values back.
      const next = { ...p };
      if (validCm(cm)) { const h = cmToInches(Number(cm)); next.heightFeet = String(Math.floor(h / 12)); next.heightInches = String(h % 12); }
      if (validKg(kg)) next.weightLbs = String(kgToLbs(Number(kg)));
      setP(next);
    }
    setUnits(u); saveBodyUnits(u); setError(""); haptic(6);
  }
  function confirmBirthday() {
    const iso = bdayISO(bday);
    const age = iso ? ageFrom(iso) : null;
    if (!iso || age === null || age > 120) return setError("Enter your birthday as MM / DD / YYYY.");
    if (age < MIN_AGE) {
      clearSignupProfile(); setP(EMPTY); setError(""); setUnderage(true);
      try { window.sessionStorage.setItem(UNDERAGE_KEY, "1"); window.sessionStorage.removeItem(STEP_KEY); } catch { /* storage disabled */ }
      return;
    }
    const next = { ...p, birthDate: iso };
    setP(next);
    go(2, next);
  }
  function confirmBody() {
    if (units === "metric") {
      if (!validCm(cm)) return setError("Enter a valid height.");
      if (!validKg(kg)) return setError("Enter a valid weight in kilograms.");
      const h = cmToInches(Number(cm));
      const next = { ...p, heightFeet: String(Math.floor(h / 12)), heightInches: String(h % 12), weightLbs: String(kgToLbs(Number(kg))) };
      setP(next);
      return go(3, next);
    }
    if (!(feet >= 3 && feet <= 8) || !(inches >= 0 && inches <= 11)) return setError("Enter a valid height.");
    if (!(weight >= 60 && weight <= 700)) return setError("Enter a valid weight in pounds.");
    go(3);
  }
  function pickBottle(v: string) {
    haptic(6);
    const next = { ...p, bottleSize: v };
    setP(next);
    setTimeout(() => go(4, next), 180);
  }

  async function emailSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!p.name.trim()) return setError("Enter your name.");
    if (password.length < 8) return setError("Password needs at least 8 characters.");
    setBusy(true); setError("");
    const profile = { ...p, name: p.name.trim() };
    saveSignupProfile(profile, true);
    const h = feet * 12 + inches;
    const { data, error: err } = await browserSupabase.auth.signUp({
      email: email.trim(), password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { display_name: profile.name, username: usernameFrom(profile.name), gender: p.gender, birth_date: p.birthDate, height_inches: h, weight_lbs: weight, bottle_size_oz: Math.round(Number(p.bottleSize)) },
      },
    });
    setBusy(false);
    if (err) return setError(authErrorText(err));
    if (data.user && data.user.identities?.length === 0) return setError("That email already has an account. Tap Log in above.");
    track("signed_up", { bottle_oz: Math.round(Number(p.bottleSize)), confirmed: !!data.session });
    if (data.session) { window.location.replace("/"); return; }
    setSentTo(email.trim());
  }

  const back = () => go(Math.max(0, step - 1));

  if (underage) return (
    <main className="grid min-h-dvh place-items-center px-6 text-center text-ink">
      <div className="max-w-[340px]">
        <Moji name="drop" size={56} className="mx-auto" />
        <h1 className="mt-4 text-[1.375rem] font-semibold">Fathom is for ages 13 and up</h1>
        <p className="mt-2 text-[0.9375rem] text-ink-2">You can&apos;t create an account yet. We didn&apos;t save your birthday or anything else you entered.</p>
      </div>
    </main>
  );

  return (
    <main className="relative min-h-dvh overflow-hidden text-ink">
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <Image src="/bg-lake-v2.jpg" alt="" fill priority sizes="100vw" className="object-cover object-top" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(243,239,248,0.55)_0%,rgba(243,239,248,0.3)_40%,rgba(243,239,248,0.75)_75%,rgba(243,239,248,0.92)_100%)]" />
      </div>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),20px)]">
        <div className="flex h-11 items-center gap-3">
          {step > 0 && !sentTo ? (
            <button type="button" onClick={back} aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/70 backdrop-blur"><Icon name="back" size={18} /></button>
          ) : <span className="h-10 w-10 shrink-0" />}
          {/* Hidden on the wait screen: going back would re-open the form for an account that already exists (0072). */}
          <div className={`flex flex-1 gap-1.5 ${sentTo ? "invisible" : ""}`} aria-hidden={!!sentTo || undefined} role="img" aria-label={`Step ${step + 1} of ${TITLES.length}`}>
            {TITLES.map((_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full transition-colors ${k <= step ? "bg-hydro" : "bg-ink/15"}`} />)}
          </div>
          <Link href="/login" className="shrink-0 rounded-full bg-white/70 px-3.5 py-2 text-[0.875rem] font-semibold text-ink-2 backdrop-blur">Log in</Link>
        </div>

        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={step} className="mt-8 flex-1"
            initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}>
            {step < 4 && !calculating && <>
              <h1 className="text-[30px] font-bold leading-tight">{TITLES[step]}</h1>
              <p className="mt-2 text-[0.9375rem] text-ink-2">{SUBS[step]}</p>
            </>}

            <div className="mt-7 space-y-4">
              {step === 0 && GENDERS.map((g) => (
                <button key={g.value} type="button" onClick={() => pickGender(g.value)}
                  className={`flex h-[58px] w-full items-center justify-between rounded-[18px] border px-5 text-[1.0625rem] font-semibold transition active:scale-[0.99] ${p.gender === g.value ? "border-ink bg-ink text-white" : "border-white/70 bg-white/80 text-ink backdrop-blur"}`}>
                  {g.label}<Icon name="chevron" size={18} className="opacity-40" />
                </button>
              ))}

              {step === 1 && (
                <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); confirmBirthday(); }}>
                  {/* Just type the numbers; slashes fill in. Faster than a date wheel on a phone. */}
                  <Field label="Birthday" type="text" inputMode="numeric" autoComplete="bday" placeholder="MM / DD / YYYY" autoFocus maxLength={14}
                    value={bday} onChange={(e) => { setBday(maskBday(e.target.value)); setError(""); }}  />
                  <p className="text-[0.8125rem] text-ink-3">Only you can see this.</p>
                  {error && <Notice>{error}</Notice>}
                  <Button type="submit" size="lg" className="w-full" disabled={bday.replace(/\D/g, "").length < 8}>Continue</Button>
                </form>
              )}

              {step === 2 && (
                <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); confirmBody(); }}>
                  <Segmented label="Units" value={units} onChange={switchUnits} className="bg-white/70 backdrop-blur" options={[{ value: "imperial", label: "ft · lb" }, { value: "metric", label: "cm · kg" }]} />
                  {units === "metric" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Height cm" type="number" inputMode="numeric" value={cm} onFocus={(e) => e.target.select()} onChange={(e) => setCm(e.target.value)} />
                    <Field label="Weight kg" type="number" inputMode="decimal" value={kg} onFocus={(e) => e.target.select()} onChange={(e) => setKg(e.target.value)} />
                  </div>
                  ) : (
                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Height ft" type="number" inputMode="numeric" value={p.heightFeet} onFocus={(e) => e.target.select()} onChange={(e) => setP({ ...p, heightFeet: e.target.value })} />
                    <Field label="in" type="number" inputMode="numeric" value={p.heightInches} onFocus={(e) => e.target.select()} onChange={(e) => setP({ ...p, heightInches: e.target.value })} />
                    <Field label="Weight lb" type="number" inputMode="decimal" value={p.weightLbs} onFocus={(e) => e.target.select()} onChange={(e) => setP({ ...p, weightLbs: e.target.value })} />
                  </div>
                  )}
                  <p className="text-[0.8125rem] text-ink-3">Only you can see this.</p>
                  {error && <Notice>{error}</Notice>}
                  <Button type="submit" size="lg" className="w-full">Continue</Button>
                </form>
              )}

              {step === 3 && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    {BOTTLE_PRESETS.map((b) => (
                      <button key={b} type="button" onClick={() => pickBottle(String(b))}
                        className={`flex h-[72px] flex-col items-center justify-center rounded-[18px] border transition active:scale-[0.98] ${Number(p.bottleSize) === b ? "border-hydro bg-hydro/15" : "border-white/70 bg-white/80 backdrop-blur"}`}>
                        <span className="num text-[24px] font-bold leading-none">{b === 17 ? "16.9" : b}</span>
                        <span className="text-[0.75rem] text-ink-3">oz</span>
                      </button>
                    ))}
                  </div>
                  {customBottle ? (
                    <form onSubmit={(e) => {
                      e.preventDefault();
                      if (bottleUnit === "ml") {
                        if (!validMl(ml)) return setError(ML_RANGE_COPY);
                        const next = { ...p, bottleSize: String(Math.round(mlToOz(Number(ml)))) };
                        if (!validBottle(next.bottleSize)) return setError(ML_RANGE_COPY);
                        setP(next); return go(4, next);
                      }
                      if (validBottle(p.bottleSize)) go(4); else setError("Enter 4 to 128 oz.");
                    }}>
                      <div className="flex items-end gap-3">
                        <div className="flex-1">
                          {bottleUnit === "ml"
                            ? <Field label="Other size (ml)" type="number" inputMode="numeric" autoFocus value={ml} onChange={(e) => setMl(e.target.value)} placeholder="750" />
                            : <Field label="Other size (oz)" type="number" inputMode="numeric" autoFocus value={p.bottleSize} onChange={(e) => setP({ ...p, bottleSize: e.target.value })} placeholder="28" />}
                        </div>
                        <Segmented label="Bottle unit" value={bottleUnit} onChange={(u) => { setBottleUnit(u); setError(""); }} className="mb-1 w-[112px] shrink-0 bg-white/70 backdrop-blur" options={[{ value: "oz", label: "oz" }, { value: "ml", label: "ml" }]} />
                        <Button type="submit" size="lg">Next</Button>
                      </div>
                      {bottleUnit === "ml" && validMl(ml) && <p className="mt-2 text-[0.8125rem] text-ink-3">About {Math.round(mlToOz(Number(ml)))} oz</p>}
                    </form>
                  ) : (
                    <button type="button" onClick={() => setCustomBottle(true)} className="w-full py-2 text-center text-[0.9375rem] font-medium text-ink-2">Different size</button>
                  )}
                  {error && <Notice>{error}</Notice>}
                </>
              )}

              {step === 4 && (
              <AnimatePresence mode="wait">
              {calculating ? (
                <motion.div key="calc" exit={{ opacity: 0, scale: 0.96, filter: "blur(4px)" }} transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}>
                  <Calculating />
                </motion.div>
              ) : (
                <motion.div key="goal" className="space-y-4" initial="hide" animate="show"
                  variants={{ hide: {}, show: { transition: { staggerChildren: 0.18 } } }}>
                  <motion.div variants={RISE} className="rounded-[24px] border border-white/70 bg-white/80 p-6 text-center shadow-[0_20px_60px_rgba(58,127,179,0.18)] backdrop-blur">
                    <span className="mx-auto grid h-12 w-12 place-items-center rounded-[14px] bg-hydro/10"><FathomMark size={30} color="var(--hydro)" /></span>
                    <p className="caps mt-3 text-[0.75rem] text-ink-2">Your daily goal</p>
                    <p className="num mt-1 text-[64px] font-bold leading-none"><CountUp to={goal} /><span className="ml-1 text-[1.5rem] text-ink-2">oz</span></p>
                    {units === "metric" && <p className="mt-1 text-[0.875rem] text-ink-3">About {(goal * 0.0295735).toFixed(1)} liters</p>}
                    <p className="mt-2 text-[0.9375rem] text-ink-2">{bottles ? `About ${bottles} of your ${p.bottleSize === "17" ? "16.9" : p.bottleSize} oz bottles.` : "a day"}</p>
                    <p className="mt-2 text-[0.75rem] leading-snug text-ink-3">An estimate, not medical advice. If you have a heart or kidney condition, are pregnant, or have been told to limit fluids, check with your doctor.</p>
                  </motion.div>

                  <motion.div variants={RISE} className="space-y-4">
                  {sentTo ? (
                    <CheckEmail email={sentTo} password={password} onChangeEmail={() => {
                      setSentTo(""); setEmailOpen(true);
                      setTimeout(() => document.querySelector<HTMLInputElement>('input[type="email"]')?.focus(), 50);
                    }} />
                  ) : (
                    <>
                      <p className="pt-1 text-center text-[0.9375rem] font-semibold">Create an account below to save your goal and start tracking</p>
                      <OAuthButton provider="apple" nextPath="/" onError={setError} onStart={() => saveSignupProfile(p, true)} />
                      <OAuthButton provider="google" nextPath="/" onError={setError} onStart={() => saveSignupProfile(p, true)} />
                      {emailOpen || socialOn === false ? (
                        <form className="space-y-3" onSubmit={emailSignup}>
                          <Field label="Name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} maxLength={60} autoComplete="name" autoFocus={emailOpen} placeholder="Jordan Smith" />
                          <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
                          <Field label="Password" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required placeholder="8+ characters"
                            right={<button type="button" onClick={() => setShowPw((s) => !s)} className="ml-2 text-[0.8125rem] font-medium text-ink-3">{showPw ? "Hide" : "Show"}</button>} />
                          <Button type="submit" size="lg" className="w-full" loading={busy}>Create account</Button>
                        </form>
                      ) : (
                        <button type="button" onClick={() => setEmailOpen(true)} className="w-full py-2 text-center text-[0.9375rem] font-medium text-ink-2">Use email instead</button>
                      )}
                      {error && <Notice>{error}</Notice>}
                      <p className="pt-1 text-center text-[0.75rem] leading-snug text-ink-3">By continuing you agree to the <Link href="/terms" className="underline">Terms of Use</Link>, including zero tolerance for abusive content, and the <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>
                    </>
                  )}
                  </motion.div>
                </motion.div>
              )}
              </AnimatePresence>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  );
}

const RESEND_WAIT_S = 30;
const POLL_MS = 4000;
const POLL_MAX_MS = 15 * 60 * 1000;
const POLL_SLOW_AFTER_MS = 2 * 60 * 1000;
const POLL_SLOW_MS = 15000;
const POLL_BACKOFF_MAX_MS = 30000;

/** Wait screen after email signup: open Mail, resend, fix the address, and continue by itself once confirmed.
 *  The password stays in component memory only (never storage) so we can sign in as soon as the link is tapped anywhere. */
function CheckEmail({ email, password, onChangeEmail }: { email: string; password: string; onChangeEmail: () => void }) {
  const [wait, setWait] = useState(RESEND_WAIT_S);
  const [resending, setResending] = useState(false);
  const [err, setErr] = useState("");
  const [offline, setOffline] = useState(false);
  const [mail, setMail] = useState<{ apple: boolean; gmail: boolean }>({ apple: false, gmail: false });

  useEffect(() => {
    const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform check needs the browser
    setMail({ apple, gmail: isNative() && /@(gmail|googlemail)\.com$/i.test(email) });
    const on = () => setOffline(!navigator.onLine);
    on();
    window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, [email]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // Auto-continue: try signing in while visible; "email not confirmed" is expected and silent. Network blips and 429s back off
  // and keep going (0084); only wrong credentials or the time cap end it, and then the copy says so.
  const [gaveUp, setGaveUp] = useState(false);
  const [round, setRound] = useState(0); // bumping restarts polling for another POLL_MAX_MS
  const [checking, setChecking] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!password) return;
    const started = Date.now();
    let stopped = false, busy = false, failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { stopped = true; if (timer) clearTimeout(timer); setGaveUp(true); };
    const schedule = () => {
      if (stopped) return;
      const base = Date.now() - started > POLL_SLOW_AFTER_MS ? POLL_SLOW_MS : POLL_MS;
      const delay = failures ? Math.min(POLL_BACKOFF_MAX_MS, POLL_MS * 2 ** failures) : base;
      if (timer) clearTimeout(timer);
      timer = setTimeout(tick, Math.max(base, delay));
    };
    const tick = async () => {
      if (stopped || busy) return;
      if (Date.now() - started > POLL_MAX_MS) { stop(); return; }
      if (document.visibilityState !== "visible" || !navigator.onLine) { schedule(); return; }
      busy = true;
      const { data, error } = await browserSupabase.auth.signInWithPassword({ email, password }).catch((e: unknown) => ({ data: { session: null }, error: e as { code?: string; message?: string } }));
      busy = false;
      if (stopped) return;
      if (data.session) { stopped = true; window.location.replace("/"); return; }
      if (error?.code === "invalid_credentials" || /invalid login credentials/i.test(error?.message ?? "")) { stop(); return; }
      failures = !error || error.code === "email_not_confirmed" || /not confirmed/i.test(error.message ?? "") ? 0 : failures + 1;
      schedule();
    };
    // Coming back from Mail (or back online): check right away instead of waiting for the next tick.
    const now = () => { if (!stopped && document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", now);
    window.addEventListener("online", now);
    schedule();
    return () => { stopped = true; if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", now); window.removeEventListener("online", now); };
  }, [email, password, round]);

  // After polling stops (or after a reload, when the password is gone): one manual check, then keep waiting if needed.
  async function continueNow() {
    if (!password) { router.push(`/login?email=${encodeURIComponent(email)}`); return; }
    setChecking(true); setErr("");
    const { data, error } = await browserSupabase.auth.signInWithPassword({ email, password }).catch((e: unknown) => ({ data: { session: null }, error: e as { code?: string; message?: string } }));
    setChecking(false);
    if (data.session) { window.location.replace("/"); return; }
    if (error?.code === "email_not_confirmed" || /not confirmed/i.test(error?.message ?? "")) {
      setErr("Not confirmed yet. Tap the link in the email first.");
      setGaveUp(false); setRound((r) => r + 1);
      return;
    }
    if (error?.code === "invalid_credentials" || /invalid login credentials/i.test(error?.message ?? "")) {
      router.push(`/login?email=${encodeURIComponent(email)}`); return;
    }
    setErr(errorText(error));
  }
  const stopped = gaveUp || !password;

  async function resend() {
    setResending(true); setErr("");
    const { error } = await browserSupabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
    setResending(false);
    if (error) { setErr(errorText(error)); return; }
    setWait(RESEND_WAIT_S);
    toast("Link sent again");
  }

  return (
    <div className="rounded-[24px] border border-white/70 bg-white/80 p-6 text-center shadow-[0_20px_60px_rgba(58,127,179,0.18)] backdrop-blur">
      <Moji name="sparkle" size={40} className="mx-auto" />
      <p className="mt-3 text-[1.1875rem] font-semibold">Check your email</p>
      <p className="mt-1 text-[0.9375rem] text-ink-2">We sent a link to <span className="break-all font-medium text-ink">{email}</span>. Tap it and you&apos;ll land right here, ready to log.</p>
      <div className="mt-5 space-y-2">
        {mail.apple && <Button size="lg" className="w-full" onClick={() => { window.location.href = "message://"; }}>Open Mail</Button>}
        {mail.gmail && <Button variant="secondary" className="w-full" onClick={() => { window.location.href = "googlegmail://"; }}>Open Gmail</Button>}
        <Button variant={mail.apple ? "ghost" : "secondary"} className="w-full" loading={resending} disabled={wait > 0 || offline} onClick={resend} aria-live="off">
          {wait > 0 ? `Resend in ${wait}s` : "Resend link"}
        </Button>
        <button type="button" onClick={onChangeEmail} className="w-full py-2 text-[0.875rem] font-medium text-ink-2">Use a different email</button>
      </div>
      <div role="status">{err && <div className="mt-3 text-left"><Notice>{err}</Notice></div>}</div>
      {stopped ? (
        <button type="button" onClick={continueNow} disabled={checking}
          className="mt-3 inline-flex min-h-11 items-center justify-center px-3 text-[0.875rem] text-ink-2 disabled:opacity-60">
          Already confirmed?&nbsp;<span className="font-semibold text-hydro">{checking ? "Checking…" : "Continue"}</span>
        </button>
      ) : (
        <p role="status" className="mt-3 flex items-center justify-center gap-2 text-[0.75rem] text-ink-3">
          {offline ? "You're offline. We'll keep checking when you're back." : (<><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-hydro motion-safe:animate-pulse" />Waiting for confirmation…</>)}
        </p>
      )}
    </div>
  );
}

const CALC_MS = 3500;
const RISE = { hide: { opacity: 0, y: 18, scale: 0.98 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } } } as const;
/** The goal number counts up once, easing out, as the card arrives. */
function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0; const t0 = performance.now(), dur = 900;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / dur); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{n}</>;
}
const CALC_LINES = ["Checking your body size", "Factoring in your age", "Sizing it to your bottle"];
const FILL_S = 2.8; // logo fills to the brim, then spills over and the goal appears (CALC_MS)
// The Fathom mark's shapes, used as the "glass" the water fills.
const MARK = (<>
  <rect x="22" y="22" width="76" height="12" rx="6" /><rect x="22" y="48" width="56" height="12" rx="6" />
  <rect x="22" y="74" width="12" height="26" rx="6" /><circle cx="60" cy="88" r="5" /><circle cx="80" cy="96" r="3.5" />
</>);
const DROPS = [{ x: 26, dx: -14, d: 0 }, { x: 40, dx: -6, d: 0.08 }, { x: 94, dx: 12, d: 0.04 }, { x: 82, dx: 6, d: 0.14 }, { x: 60, dx: 0, d: 0.1 }];
function Calculating() {
  const [i, setI] = useState(0);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  useEffect(() => { const t = setInterval(() => setI((n) => Math.min(n + 1, CALC_LINES.length - 1)), 1100); return () => clearInterval(t); }, []);
  const wave = "M-120 0 q15 -6 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V140 H-120 Z";
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <svg width={132} height={132} viewBox="0 0 120 120" aria-hidden className="overflow-visible">
        <defs><clipPath id={`m${id}`}>{MARK}</clipPath></defs>
        <g fill="var(--hydro)" opacity={0.16}>{MARK}</g>
        <g clipPath={`url(#m${id})`}>
          {/* Water rises from the bottom past the top bar; the wave keeps sliding sideways. */}
          <motion.g initial={{ y: 104 }} animate={{ y: 16 }} transition={{ duration: FILL_S, ease: [0.4, 0, 0.3, 1] }}>
            <motion.path d={wave} fill="var(--hydro)" animate={{ x: [0, 60] }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }} />
          </motion.g>
        </g>
        {/* At the brim it spills over the top and runs down the sides. */}
        {DROPS.map((d, k) => (
          <motion.circle key={k} cx={d.x} cy={20} r={3.2} fill="var(--hydro)" initial={{ opacity: 0, x: 0, y: 0 }}
            animate={{ opacity: [0, 1, 1, 0], x: [0, d.dx * 0.4, d.dx], y: [0, -6, 70] }}
            transition={{ delay: FILL_S + d.d, duration: 0.6, ease: "easeIn", times: [0, 0.15, 0.4, 1] }} />
        ))}
      </svg>
      <AnimatePresence mode="wait">
        <motion.p key={i} className="mt-6 text-[0.9375rem] text-ink-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
          {CALC_LINES[i]}…
        </motion.p>
      </AnimatePresence>
      <h1 className="mt-1 text-[26px] font-bold leading-tight">Calculating your goal</h1>
    </div>
  );
}
