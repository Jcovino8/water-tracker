"use client";

// Onboarding before the sign-up wall: a few quick questions, then the user's personal daily goal,
// then "create your account" (which only asks for login details). Returning users can log in at any step.

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { defaultGoalOz } from "@/lib/tally";
import { readSignupProfile, saveSignupProfile, type SignupProfile } from "@/lib/onboarding";
import { FathomMark } from "@/components/fathom-logo";
import { Button, Field, Icon, Notice } from "@/components/ui";
import { Moji, type MojiName } from "@/components/tallymoji";
import { BottleSizePicker, validBottle } from "@/components/bottle-size";

const GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "nonbinary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const EMPTY: SignupProfile = { name: "", gender: "", heightFeet: "", heightInches: "", weightLbs: "", bottleSize: "" };
const STEPS: { moji: MojiName; title: string; sub: string }[] = [
  { moji: "sparkle", title: "What should we call you?", sub: "This is how friends will see you." },
  { moji: "target", title: "Which best describes you?", sub: "It helps us size your daily goal." },
  { moji: "up", title: "Your height and weight", sub: "Bigger bodies need more water. Only you can see this." },
  { moji: "bottle", title: "Your everyday bottle", sub: "Each tap of your Fathom tag logs one full bottle." },
  { moji: "drop", title: "Your daily goal", sub: "" },
];

export default function GetStartedPage() {
  const router = useRouter();
  const [p, setP] = useState<SignupProfile>(() => (typeof window === "undefined" ? EMPTY : readSignupProfile() ?? EMPTY));
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [error, setError] = useState("");
  const set = (k: keyof SignupProfile) => (v: string) => setP((x) => ({ ...x, [k]: v }));

  const feet = Number(p.heightFeet), inches = Number(p.heightInches || 0), weight = Number(p.weightLbs);
  const goal = defaultGoalOz(p.gender, feet * 12 + inches || null, weight || null);
  const bottles = validBottle(p.bottleSize) ? Math.ceil(goal / Number(p.bottleSize)) : null;

  function check(): string {
    if (step === 0 && !p.name.trim()) return "Enter your name.";
    if (step === 1 && !p.gender) return "Pick one. \"Prefer not to say\" is fine.";
    if (step === 2) {
      if (!(feet >= 3 && feet <= 8) || !(inches >= 0 && inches <= 11)) return "Enter a valid height.";
      if (!(weight >= 60 && weight <= 700)) return "Enter a valid weight in pounds.";
    }
    if (step === 3 && !validBottle(p.bottleSize)) return "Pick your bottle size.";
    return "";
  }
  function next() {
    const e = check();
    setError(e);
    if (e) return;
    saveSignupProfile({ ...p, name: p.name.trim() });
    if (step === STEPS.length - 1) {
      track("onboarding_completed", { goal_oz: goal });
      router.push("/login?mode=signup");
      return;
    }
    if (step === 0) track("onboarding_started");
    setDir(1); setStep(step + 1);
  }
  const back = () => { setError(""); setDir(-1); setStep(Math.max(0, step - 1)); };

  const s = STEPS[step];
  const first = p.name.trim().split(/\s+/)[0];

  return (
    <main className="relative min-h-dvh overflow-hidden text-ink">
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <Image src="/bg-lake-v2.jpg" alt="" fill priority sizes="100vw" className="object-cover object-top" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(243,239,248,0.55)_0%,rgba(243,239,248,0.3)_40%,rgba(243,239,248,0.75)_75%,rgba(243,239,248,0.92)_100%)]" />
      </div>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-6 pb-[max(env(safe-area-inset-bottom),28px)] pt-[max(env(safe-area-inset-top),20px)]">
        {/* Header: back, progress, log in */}
        <div className="flex h-11 items-center gap-3">
          <button type="button" onClick={step ? back : () => router.push("/welcome")} aria-label="Back"
            className="grid h-10 w-10 place-items-center rounded-full bg-white/70 backdrop-blur"><Icon name="back" size={18} /></button>
          <div className="flex flex-1 gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full transition-colors ${k <= step ? "bg-hydro" : "bg-ink/15"}`} />)}
          </div>
          <Link href="/login" className="rounded-full bg-white/70 px-3.5 py-2 text-[14px] font-semibold text-ink-2 backdrop-blur">Log in</Link>
        </div>

        <div className="relative mt-8 flex-1">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={step} custom={dir}
              initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -40 }}
              transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}>
              <Moji name={s.moji} size={52} />
              <h1 className="mt-4 text-[30px] font-bold leading-tight">{step === 4 ? (first ? `${first}, here's your goal` : s.title) : s.title}</h1>
              {s.sub && <p className="mt-2 text-[15px] text-ink-2">{s.sub}</p>}

              <form className="mt-7 space-y-4" onSubmit={(e) => { e.preventDefault(); next(); }}>
                {step === 0 && (
                  <Field label="Name" value={p.name} onChange={(e) => set("name")(e.target.value)} autoComplete="name" autoFocus placeholder="Jordan Smith" />
                )}
                {step === 1 && (
                  <div className="grid grid-cols-2 gap-3">
                    {GENDERS.map((g) => (
                      <button key={g.value} type="button" onClick={() => set("gender")(g.value)}
                        className={`h-14 rounded-[16px] border text-[15px] font-semibold transition ${p.gender === g.value ? "border-ink bg-ink text-white" : "border-line bg-white/75 text-ink"}`}>
                        {g.label}
                      </button>
                    ))}
                  </div>
                )}
                {step === 2 && (
                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Height ft" type="number" inputMode="numeric" value={p.heightFeet} onChange={(e) => set("heightFeet")(e.target.value)} placeholder="5" autoFocus />
                    <Field label="in" type="number" inputMode="numeric" value={p.heightInches} onChange={(e) => set("heightInches")(e.target.value)} placeholder="10" />
                    <Field label="Weight lb" type="number" inputMode="decimal" value={p.weightLbs} onChange={(e) => set("weightLbs")(e.target.value)} placeholder="170" />
                  </div>
                )}
                {step === 3 && <BottleSizePicker value={p.bottleSize} onChange={set("bottleSize")} />}
                {step === 4 && (
                  <div className="rounded-[24px] border border-white/70 bg-white/80 p-6 text-center shadow-[0_20px_60px_rgba(58,127,179,0.18)] backdrop-blur">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-[16px] bg-hydro/10"><FathomMark size={36} color="var(--hydro)" /></span>
                    <p className="num mt-4 text-[64px] font-bold leading-none">{goal}<span className="ml-1 text-[24px] text-ink-2">oz</span></p>
                    <p className="mt-2 text-[15px] text-ink-2">a day{bottles ? `, about ${bottles} of your ${p.bottleSize} oz bottles` : ""}.</p>
                    <p className="mt-4 text-[13px] leading-snug text-ink-3">It adapts every day for workouts, heat, sleep and caffeine once you connect a wearable.</p>
                  </div>
                )}

                {error && <Notice>{error}</Notice>}
                <Button type="submit" size="lg" className="w-full">{step === 4 ? "Create my account" : "Continue"}</Button>
                {step === 4 && <p className="text-center text-[13px] text-ink-3">Free. Saves your goal and starts your streak.</p>}
              </form>
            </motion.div>
          </AnimatePresence>
        </div>

        <p className="mt-6 text-center text-[14px] text-ink-3">Already have an account? <Link href="/login" className="font-semibold text-hydro">Log in</Link></p>
      </div>
    </main>
  );
}
