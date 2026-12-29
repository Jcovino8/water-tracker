"use client";

import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Bubbles,
  Burst,
  display,
  Eyebrow,
  haptic,
  KineticLine,
  Liquid,
  SourceLink,
} from "./fx";
import { Moji, type MojiName } from "@/components/tallymoji";
import { feedback, sfx } from "@/lib/feedback";
import { CoachScreen, CrewScreen, NfcLoggedScreen, PhoneScreen, TallyPush, TodayScreen, type BoardRow, type ChatLine } from "./app-preview";

export type OnboardingData = { ozToday: number };

export type SceneProps = {
  data: OnboardingData;
  setData: (data: OnboardingData) => void;
  onDone: () => void;
  onNext: () => void;
  onFinish: () => void;
};

const BOTTLE_OZ = 25;
const GOAL_OZ = 100;
const AVERAGE_OZ = 44;

function CountUp({ to, duration = 1.4, delay = 0 }: { to: number; duration?: number; delay?: number }) {
  const value = useMotionValue(0);
  const rounded = useTransform(value, (latest) => Math.round(latest));

  useEffect(() => {
    const controls = animate(value, to, { duration, delay, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [to, duration, delay, value]);

  return <motion.span>{rounded}</motion.span>;
}

/* ------------------------------------------------------------------ */
/* 0. Cold open                                                        */
/* ------------------------------------------------------------------ */

export function ColdOpen() {
  return (
    <div className="relative flex h-full flex-col items-center justify-center px-7 text-center">
      <Bubbles count={22} seed={11} />

      {/* Falling drop + splash ring */}
      <div className="relative h-40 w-full">
        <motion.div
          className="absolute left-1/2 top-0 h-10 w-7 -translate-x-1/2"
          initial={{ y: -120, opacity: 0 }}
          animate={{ y: [-120, 96], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 0.9, ease: "easeIn", times: [0, 0.2, 0.9, 1] }}
        >
          <svg viewBox="0 0 24 32" className="h-full w-full fill-cyan-300 drop-shadow-[0_0_14px_rgba(103,232,249,0.9)]">
            <path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" />
          </svg>
        </motion.div>
        {[0, 0.15, 0.3].map((delay) => (
          <motion.div
            key={delay}
            className="absolute left-1/2 top-[124px] h-6 w-24 -translate-x-1/2 rounded-[50%] border-2 border-cyan-300/70"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: [0, 3.4], opacity: [0.9, 0] }}
            transition={{ delay: 0.85 + delay, duration: 1.4, ease: "easeOut" }}
          />
        ))}
      </div>

      <h1 className={`${display} text-[13vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-7xl`}>
        <KineticLine text="You're up to" delay={1.1} />
        <br />
        <motion.span
          className="inline-block bg-gradient-to-b from-cyan-200 to-cyan-500 bg-clip-text text-transparent"
          initial={{ scale: 2.4, opacity: 0, filter: "blur(18px)" }}
          animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
          transition={{ delay: 1.55, type: "spring", stiffness: 180, damping: 16 }}
        >
          60% water.
        </motion.span>
      </h1>

      <motion.p
        className="mt-6 max-w-xs text-lg text-white/70"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 2.6, duration: 0.6 }}
      >
        So why are you running yours on empty?
      </motion.p>

      <motion.div
        className="mt-5"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 3 }}
      >
        <SourceLink href="https://www.usgs.gov/special-topics/water-science-school/science/water-you-water-and-human-body">
          USGS Water Science School
        </SourceLink>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Shortfall: 7 in 10 people fall short                             */
/* ------------------------------------------------------------------ */

export function Shortfall() {
  useEffect(() => {
    const timers = Array.from({ length: 7 }, (_, i) => window.setTimeout(() => sfx("pop"), 900 + i * 140));
    timers.push(window.setTimeout(() => sfx("thud"), 2200));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Eyebrow>The hydration gap</Eyebrow>
      <h2 className={`${display} mt-4 text-[22vw] font-extrabold leading-[0.85] tracking-[-0.05em] text-white sm:text-[8rem]`}>
        <CountUp to={7} delay={0.3} duration={0.8} /><span className="text-rose-300"> in 10</span>
      </h2>
      <motion.p className="mt-3 text-xl font-semibold text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
        Americans don&apos;t get the water they need each day.
      </motion.p>

      <div className="mt-8 grid grid-cols-5 gap-3">
        {Array.from({ length: 10 }, (_, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 18, scale: 0.6 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.9 + i * 0.14, type: "spring", stiffness: 260, damping: 16 }} className="flex justify-center">
            <svg viewBox="0 0 24 32" className={`h-14 w-10 ${i < 7 ? "fill-rose-400/80" : "fill-cyan-300 drop-shadow-[0_0_10px_rgba(103,232,249,0.8)]"}`}>
              <path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" />
            </svg>
          </motion.div>
        ))}
      </div>

      <motion.p className="mt-8 text-lg text-white/70" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.4 }}>
        And most of them don&apos;t notice. Thirst shows up late.
      </motion.p>
      <motion.div className="mt-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.8 }}>
        <SourceLink href="https://europepmc.org/article/MED/42921277">Current Developments in Nutrition, 2026 (NHANES)</SourceLink>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Effects: what even mild dehydration does                            */
/* ------------------------------------------------------------------ */

const EFFECTS: { moji: MojiName; title: string; body: string }[] = [
  { moji: "moon", title: "More tired", body: "Fatigue rises and energy drops." },
  { moji: "target", title: "Harder to focus", body: "Concentration and alertness slip." },
  { moji: "hourglass", title: "Slower memory", body: "Working memory and reaction time lag." },
  { moji: "bolt", title: "Headaches", body: "Reported more often, especially by women." },
  { moji: "down", title: "Worse mood", body: "More tension, anxiety and irritability." },
  { moji: "flame", title: "Weaker workouts", body: "At 2%, performance and coordination suffer." },
];

export function Effects() {
  useEffect(() => {
    const timers = EFFECTS.map((_, i) => window.setTimeout(() => sfx("tick"), 1100 + i * 260));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Eyebrow>It doesn&apos;t take much</Eyebrow>
      <h2 className={`${display} mt-3 text-[11vw] font-extrabold leading-[0.95] tracking-[-0.03em] text-white sm:text-6xl`}>
        <KineticLine text="Lose just 1–2%" delay={0.15} stagger={0.07} />
        <br />
        <span className="text-white/60"><KineticLine text="of your body's water…" delay={0.5} stagger={0.05} /></span>
      </h2>
      <div className="mt-7 grid grid-cols-2 gap-2.5">
        {EFFECTS.map((e, i) => (
          <motion.div key={e.title} initial={{ opacity: 0, x: i % 2 ? 24 : -24 }} animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.1 + i * 0.26, type: "spring", stiffness: 200, damping: 20 }}
            className="rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm">
            <Moji name={e.moji} size={26} />
            <p className="mt-2 text-[15px] font-bold text-white">{e.title}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-white/60">{e.body}</p>
          </motion.div>
        ))}
      </div>
      <motion.p className="mt-5 text-[13px] text-white/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3 }}>
        For a 170 lb person, 2% is about 54 oz of water.
      </motion.p>
      <motion.div className="mt-3 flex flex-wrap gap-x-3 gap-y-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.2 }}>
        <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/14681709/">Maughan, Eur J Clin Nutr</SourceLink>
        <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/21736786/">Ganio, Br J Nutr</SourceLink>
        <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/22190027/">Armstrong, J Nutr</SourceLink>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Benefits: what drinking more actually does                          */
/* ------------------------------------------------------------------ */

const BENEFITS: { stat: number; suffix: string; label: string; body: string; href: string; source: string }[] = [
  { stat: 60, suffix: "%", label: "lower kidney stone risk", body: "with high fluid intake, across randomized trials.", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4831051/", source: "J Nephrol meta-analysis" },
  { stat: 47, suffix: "%", label: "fewer bladder infections", body: "when women prone to UTIs drank 1.5 L more a day.", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6584323/", source: "JAMA Intern Med RCT" },
  { stat: 44, suffix: "%", label: "more weight lost", body: "drinking 500 mL before meals on a diet, in 12 weeks.", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11589796/", source: "JAMA Netw Open review" },
];

export function Benefits() {
  useEffect(() => {
    const timers = BENEFITS.map((_, i) => window.setTimeout(() => sfx("drop"), 700 + i * 650));
    timers.push(window.setTimeout(() => sfx("success"), 700 + BENEFITS.length * 650));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Bubbles count={16} seed={42} />
      <Eyebrow>The upside</Eyebrow>
      <h2 className={`${display} mt-3 text-[11vw] font-extrabold leading-[0.95] tracking-[-0.03em] text-white sm:text-6xl`}>
        <KineticLine text="Drink more," delay={0.1} />
        <br />
        <span className="bg-gradient-to-b from-emerald-200 to-cyan-400 bg-clip-text text-transparent"><KineticLine text="feel the difference." delay={0.35} /></span>
      </h2>
      <div className="mt-7 space-y-3">
        {BENEFITS.map((b, i) => (
          <motion.div key={b.label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 + i * 0.65, type: "spring", stiffness: 180, damping: 18 }}
            className="flex items-center gap-4 rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.07] p-4">
            <p className={`${display} w-[5.2rem] shrink-0 text-5xl font-extrabold tabular-nums text-emerald-200`}>
              <CountUp to={b.stat} delay={0.8 + i * 0.65} duration={1} />{b.suffix}
            </p>
            <div className="min-w-0">
              <p className="text-[15px] font-bold leading-tight text-white">{b.label}</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-white/60">{b.body}</p>
              <div className="mt-1"><SourceLink href={b.href}>{b.source}</SourceLink></div>
            </div>
          </motion.div>
        ))}
      </div>
      <motion.p className="mt-5 text-[15px] text-white/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.9 }}>
        Plus better mood and sharper focus when you&apos;re topped up.
      </motion.p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Reality check: you vs. the average                              */
/* ------------------------------------------------------------------ */

export function Reality() {
  const headline = "Most of us aren't even close.";
  const kicker = "Four Fathom bottles a day gets you there.";

  const rows = [
    { label: "Average US adult, all day", oz: AVERAGE_OZ, color: "from-rose-300 to-rose-500", glow: false },
    { label: "Four Fathom bottles", oz: GOAL_OZ, color: "from-emerald-300 to-emerald-500", glow: true },
  ];

  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Eyebrow>Reality check</Eyebrow>
      <p className={`${display} mt-4 text-[28vw] font-extrabold leading-[0.8] tracking-[-0.06em] text-white sm:text-[9rem]`}>
        <CountUp to={AVERAGE_OZ} delay={0.2} />
        <span className="ml-2 text-[10vw] text-rose-300 sm:text-5xl">oz</span>
      </p>
      <motion.p
        className="mt-4 text-lg text-white/75"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6 }}
      >
        That&apos;s all the plain water the average American adult drinks in a whole day.
      </motion.p>

      <div className="mt-8 grid gap-4">
        {rows.map((row, index) => (
          <div key={row.label}>
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className={row.glow ? "font-bold text-white" : "text-white/60"}>{row.label}</span>
              <span className="font-semibold tabular-nums text-white/90">
                <CountUp to={row.oz} delay={1 + index * 0.25} duration={1.2} /> oz
              </span>
            </div>
            <div className="h-4 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className={`h-full rounded-full bg-gradient-to-r ${row.color} ${row.glow ? "shadow-[0_0_24px_rgba(103,232,249,0.8)]" : ""}`}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(2, (row.oz / GOAL_OZ) * 100)}%` }}
                transition={{ delay: 1 + index * 0.25, duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </div>
        ))}
      </div>

      <motion.div
        className="mt-8"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 2.3, type: "spring" }}
      >
        <p className={`${display} text-3xl font-bold leading-tight text-white`}>{headline}</p>
        <p className="mt-1 text-lg text-cyan-200">{kicker}</p>
        <div className="mt-4">
          <SourceLink href="https://www.cdc.gov/nutrition/php/data-research/fast-facts-water-consumption.html">
            CDC, NHANES 2015-2018
          </SourceLink>
        </div>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Brain fog: the scene is literally blurry until you drink        */
/* ------------------------------------------------------------------ */

const SIPS_NEEDED = 3;

export function BrainFog({ onDone, onNext }: SceneProps) {
  const [sips, setSips] = useState(0);
  const [ripples, setRipples] = useState<number[]>([]);
  const clear = sips >= SIPS_NEEDED;
  const fog = 1 - sips / SIPS_NEEDED;

  const symptoms = [
    { label: "Fatigue", left: "4%", top: "12%" },
    { label: "Tension", left: "56%", top: "30%" },
    { label: "Headache", left: "8%", top: "52%" },
    { label: "Can't focus", left: "50%", top: "72%" },
  ];

  function sip(event: React.MouseEvent) {
    event.stopPropagation();
    if (clear) {
      onNext();
      return;
    }
    const id = Date.now();
    setRipples((current) => [...current, id]);
    window.setTimeout(() => setRipples((current) => current.filter((ripple) => ripple !== id)), 1000);
    haptic(sips === SIPS_NEEDED - 1 ? [20, 60, 40] : 25);
    const next = sips + 1;
    setSips(next);
    if (next >= SIPS_NEEDED) onDone();
  }

  return (
    <div className="relative flex h-full flex-col px-7 pt-6">
      <motion.div
        className="flex flex-1 flex-col"
        animate={{
          filter: `blur(${fog * 3.2}px) grayscale(${fog * 0.9}) brightness(${0.8 + (1 - fog) * 0.2})`,
          x: clear ? 0 : [0, -2, 2, -1, 0],
        }}
        transition={{
          filter: { duration: 0.8 },
          x: { duration: 0.5, repeat: clear ? 0 : Infinity, repeatDelay: 1.6 },
        }}
      >
        <Eyebrow>Why it matters</Eyebrow>
        <h2 className={`${display} mt-3 text-[11vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-6xl`}>
          {clear ? "Ahh. That's better." : "This is your brain, 2% low."}
        </h2>
        <p className="mt-3 text-lg text-white/70">
          {clear
            ? "Even mild dehydration measurably drags down mood, energy and focus. A few sips flips it back."
            : "Losing just 1-2% of your body's water is enough to feel it."}
        </p>

        <div className="relative flex-1">
          <AnimatePresence>
            {!clear &&
              symptoms.map((symptom, index) => (
                <motion.span
                  key={symptom.label}
                  className="absolute whitespace-nowrap rounded-full border border-rose-300/40 bg-rose-500/15 px-4 py-2 text-base font-semibold text-rose-100"
                  style={{ left: symptom.left, top: symptom.top }}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{
                    opacity: index < SIPS_NEEDED - sips + 1 ? 1 : 0.15,
                    scale: 1,
                    x: [0, 10, -6, 0],
                    y: [0, -8, 6, 0],
                  }}
                  exit={{ opacity: 0, scale: 1.8, filter: "blur(8px)" }}
                  transition={{
                    opacity: { duration: 0.4 },
                    scale: { delay: 0.3 + index * 0.12, type: "spring" },
                    x: { duration: 3 + index * 0.4, repeat: Infinity, ease: "easeInOut" },
                    y: { duration: 2.6 + index * 0.5, repeat: Infinity, ease: "easeInOut" },
                  }}
                >
                  {symptom.label}
                </motion.span>
              ))}
          </AnimatePresence>
          {clear && <Burst key="clear" count={30} spread={180} seed={21} />}
        </div>
      </motion.div>

      <div className="relative pb-6 text-center">
        <div className="mb-4 flex justify-center gap-2">
          {Array.from({ length: SIPS_NEEDED }, (_, index) => (
            <motion.span
              key={index}
              className="h-2 w-10 rounded-full"
              animate={{ backgroundColor: index < sips ? "#67e8f9" : "rgba(255,255,255,0.15)" }}
            />
          ))}
        </div>
        <motion.button
          type="button"
          onClick={sip}
          whileTap={{ scale: 0.92 }}
          className={`relative w-full overflow-hidden rounded-2xl py-4 text-lg font-bold text-[#04131a] shadow-[0_10px_40px_rgba(34,211,238,0.4)] ${
            clear ? "bg-white" : "bg-gradient-to-b from-cyan-300 to-cyan-500"
          }`}
        >
          {ripples.map((id) => (
            <motion.span
              key={id}
              className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/50"
              initial={{ scale: 0, opacity: 0.8 }}
              animate={{ scale: 12, opacity: 0 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
          ))}
          <span className="relative">
            {clear ? "Keep going" : sips === 0 ? "Take a sip" : `Another sip (${SIPS_NEEDED - sips} left)`}
          </span>
        </motion.button>
        <div className="mt-3 flex justify-center gap-4">
          <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/21736786/">Ganio et al., 2011</SourceLink>
          <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/22190027/">Armstrong et al., 2012</SourceLink>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Notification hell: swipe away the nagging                       */
/* ------------------------------------------------------------------ */

const NAGS = [
  { app: "HydroNag", text: "Time to drink water!", time: "now" },
  { app: "HydroNag", text: "You haven't logged anything in 4 hours.", time: "2m" },
  { app: "AquaLog", text: "Enter amount (oz): ____", time: "5m" },
  { app: "HydroNag", text: "Did you log the water from lunch?", time: "12m" },
  { app: "AquaLog", text: "Streak lost. Start over?", time: "1h" },
  { app: "HydroNag", text: "Reminder: drink water.", time: "1h" },
  { app: "HydroNag", text: "Are you still there?", time: "2h" },
];

export function NotificationHell({ onDone, onNext }: SceneProps) {
  const [shown, setShown] = useState(0);
  const [dismissed, setDismissed] = useState<number[]>([]);
  const allShown = shown >= NAGS.length;
  const visible = NAGS.map((nag, index) => ({ ...nag, index })).filter(
    (nag) => nag.index < shown && !dismissed.includes(nag.index),
  );
  const cleared = allShown && visible.length === 0;

  useEffect(() => {
    if (allShown) return;
    const timer = window.setTimeout(() => {
      setShown((current) => current + 1);
      haptic(12);
    }, shown === 0 ? 700 : 420);
    return () => window.clearTimeout(timer);
  }, [shown, allShown]);

  useEffect(() => {
    if (!cleared) return;
    haptic([15, 50, 30]);
    onDone();
  }, [cleared, onDone]);

  function dismiss(index: number) {
    setDismissed((current) => [...current, index]);
    haptic(8);
  }

  return (
    <div className="relative flex h-full flex-col px-7 pt-6">
      <Eyebrow>The problem with tracking</Eyebrow>
      <AnimatePresence mode="wait">
        <motion.h2
          key={cleared ? "after" : "before"}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -14 }}
          className={`${display} mt-3 text-[10vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-6xl`}
        >
          {cleared ? "Fathom only speaks up when it matters." : "Every other water app: nag, nag, nag."}
        </motion.h2>
      </AnimatePresence>

      {/* Phone */}
      <div className="relative mx-auto mt-6 w-full max-w-[300px] flex-1">
        <div className="absolute inset-0 rounded-[44px] border-[6px] border-white/15 bg-gradient-to-b from-[#16202c] to-[#0a0f15] shadow-[0_30px_80px_rgba(0,0,0,0.6)]">
          <div className="mx-auto mt-2.5 h-6 w-24 rounded-full bg-black" />
          <p className={`${display} mt-6 text-center text-6xl font-semibold text-white/90`}>9:41</p>
          <p className="text-center text-sm text-white/50">Monday, all day long</p>

          <div className="absolute inset-x-3 top-36 bottom-3 overflow-hidden">
            <AnimatePresence>
              {visible
                .slice()
                .reverse()
                .map((nag) => (
                  <motion.div
                    key={nag.index}
                    layout
                    drag="x"
                    dragSnapToOrigin
                    onDragEnd={(_, info) => {
                      if (Math.abs(info.offset.x) > 80) dismiss(nag.index);
                    }}
                    onClick={(event) => event.stopPropagation()}
                    initial={{ opacity: 0, y: -40, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 300, transition: { duration: 0.25 } }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className="mb-2 cursor-grab touch-pan-y rounded-2xl bg-white/12 p-3 backdrop-blur-xl active:cursor-grabbing"
                    style={{ backgroundColor: "rgba(255,255,255,0.11)" }}
                  >
                    <div className="flex items-center justify-between text-[11px] text-white/50">
                      <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wide">
                        <span className="h-3.5 w-3.5 rounded bg-gradient-to-br from-rose-400 to-orange-400" />
                        {nag.app}
                      </span>
                      <span>{nag.time}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-white">{nag.text}</p>
                  </motion.div>
                ))}
            </AnimatePresence>

            {cleared && (
              <motion.div initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 24, delay: 0.3 }}>
                <TallyPush title="26 oz behind pace" body="It's been 2 hours since your last drink. Time for a refill." />
                <p className="mt-4 text-center text-[13px] leading-snug text-white/60">One nudge, only when you&apos;re behind your usual pace. Never during quiet hours.</p>
              </motion.div>
            )}
          </div>
        </div>
      </div>

      <div className="py-5">
        <motion.button
          type="button"
          disabled={!allShown}
          onClick={(event) => {
            event.stopPropagation();
            if (cleared) onNext();
            else setDismissed(NAGS.map((_, index) => index));
          }}
          whileTap={{ scale: 0.96 }}
          className={`w-full rounded-2xl py-4 text-lg font-bold transition disabled:opacity-30 ${
            cleared ? "bg-white text-[#04131a]" : "border border-white/20 bg-white/10 text-white backdrop-blur"
          }`}
        >
          {cleared ? "Keep going" : allShown ? "Swipe them away, or clear all" : "Incoming..."}
        </motion.button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Tap the cap: the product moment                                 */
/* ------------------------------------------------------------------ */

export function TapTheCap({ onDone, onNext }: SceneProps) {
  const [oz, setOz] = useState(0);
  const [phase, setPhase] = useState<"idle" | "moving" | "logged" | "leaving">("idle");
  const done = oz >= GOAL_OZ;

  function tap(event: React.MouseEvent) {
    event.stopPropagation();
    if (done || phase !== "idle") return;
    setPhase("moving");
  }

  // The phone reaching the tag drives the log, exactly like the real NFC read.
  function arrived() {
    if (phase !== "moving") return;
    const next = Math.min(oz + BOTTLE_OZ, GOAL_OZ);
    setOz(next);
    setPhase("logged");
    feedback(next >= GOAL_OZ ? "success" : "drop", next >= GOAL_OZ ? [30, 60, 30, 60, 80] : [18, 30, 18]);
    window.setTimeout(() => {
      setPhase("leaving");
      if (next >= GOAL_OZ) onDone();
    }, 1400);
  }

  return (
    <div className="relative flex h-full flex-col items-center px-6 pt-6 text-center">
      <Eyebrow>Meet Fathom</Eyebrow>
      <h2 className={`${display} mt-2 text-[12vw] font-extrabold leading-[0.9] tracking-[-0.05em] text-white sm:text-6xl`}>
        <KineticLine text="Sip. Tap. Track." delay={0.1} stagger={0.14} />
      </h2>
      <AnimatePresence mode="wait">
        <motion.p key={done ? "done" : oz === 0 ? "start" : "going"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          className="mt-2 h-6 text-[15px] text-white/70">
          {done ? "Goal hit. A whole day, in four taps." : oz === 0 ? "Tap your phone to the Fathom tag. Try it." : "Logged. No typing, no menus. Again."}
        </motion.p>
      </AnimatePresence>

      <div role="button" tabIndex={0} onClick={tap} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") tap(e as unknown as React.MouseEvent); }}
        aria-label={`Tap your phone to the Fathom tag to log ${BOTTLE_OZ} ounces`}
        className="relative mt-2 w-full flex-1 cursor-pointer touch-manipulation rounded-[20px] outline-none focus-visible:ring-2 focus-visible:ring-white/70">
        {/* Bottle with the Fathom tag */}
        <div className="absolute bottom-[6%] right-[4%] flex flex-col items-center">
          <div className="h-7 w-14 rounded-t-lg rounded-b-sm bg-gradient-to-b from-slate-200 to-slate-400" />
          <div className="relative -mt-0.5 h-[150px] w-[78px] overflow-hidden rounded-b-[26px] rounded-t-[16px] border-[3px] border-white/35 bg-white/[0.05]">
            <Liquid level={oz / GOAL_OZ} colorFrom={done ? "#6ee7b7" : "#67e8f9"} colorTo={done ? "#059669" : "#0e7490"} />
            <div className="absolute left-1/2 top-6 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-[#0b1118] ring-2 ring-cyan-300/70">
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-cyan-300" strokeWidth="2.2" strokeLinecap="round"><path d="M8.5 8.5a5 5 0 0 1 0 7" /><path d="M12 6a8.5 8.5 0 0 1 0 12" /><path d="M15.5 3.5a12 12 0 0 1 0 17" /></svg>
            </div>
            <AnimatePresence>
              {phase === "logged" && [0, 0.12, 0.24].map((d) => (
                <motion.span key={`${oz}-${d}`} className="pointer-events-none absolute left-1/2 top-[42px] h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-300"
                  initial={{ scale: 0.4, opacity: 1 }} animate={{ scale: 4, opacity: 0 }} exit={{ opacity: 0 }} transition={{ delay: d, duration: 0.9 }} />
              ))}
            </AnimatePresence>
          </div>
          <span className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50">Fathom tag</span>
        </div>

        {/* The real app, on a phone that moves to the tag */}
        <motion.div className="absolute inset-y-0 left-0 w-[68%] origin-bottom-left"
          animate={phase === "moving" || phase === "logged" ? { x: "9%", y: "3%", rotate: 7 } : { x: 0, y: 0, rotate: 0 }}
          transition={phase === "moving" ? { type: "spring", stiffness: 220, damping: 20 } : { type: "spring", stiffness: 140, damping: 18 }}
          onAnimationComplete={() => { if (phase === "moving") arrived(); if (phase === "leaving") setPhase("idle"); }}>
          <PhoneScreen tabs={phase !== "logged"}>
            {phase === "logged" ? <NfcLoggedScreen amount={BOTTLE_OZ} oz={oz} goal={GOAL_OZ} /> : <TodayScreen oz={oz} goal={GOAL_OZ} bottle={BOTTLE_OZ} streak={4} avg={92} expectedFrac={0.55} />}
          </PhoneScreen>
        </motion.div>
        {done && <Burst key="goal" count={70} spread={300} seed={42} />}
      </div>

      <div className="w-full pb-5 pt-2">
        <AnimatePresence mode="wait">
          {done ? (
            <motion.button key="next" type="button" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }} whileTap={{ scale: 0.96 }}
              onClick={(event) => { event.stopPropagation(); onNext(); }}
              className="w-full rounded-2xl bg-white py-4 text-lg font-extrabold text-[#04131a] shadow-[0_15px_50px_rgba(255,255,255,0.25)]">
              Keep going
            </motion.button>
          ) : (
            <motion.p key="hint" exit={{ opacity: 0 }} className="text-sm text-white/60">
              Each tap logs one full bottle, sized to your bottle. That&apos;s the real tap screen.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Progress: the real Today screen, streaks and weekly trend        */
/* ------------------------------------------------------------------ */

const WEEK = [
  { d: "T", oz: 62 }, { d: "W", oz: 78 }, { d: "T", oz: 96 }, { d: "F", oz: 104 }, { d: "S", oz: 106 }, { d: "S", oz: 112 }, { d: "M", oz: 100 },
];

export function Progress() {
  useEffect(() => {
    const timers = WEEK.map((w, i) => window.setTimeout(() => sfx(w.oz >= GOAL_OZ ? "pop" : "tick"), 500 + i * 120));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="relative flex h-full flex-col px-6 pt-6">
      <Eyebrow>Watch it add up</Eyebrow>
      <h2 className={`${display} mt-2 text-[10vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-5xl`}>
        <KineticLine text="Your pace, streak and week." delay={0.1} stagger={0.07} />
      </h2>
      <p className="mt-2 text-[15px] text-white/65">The ring marks where you should be by now, so you always know if you&apos;re on pace.</p>
      <div className="relative mt-3 flex-1 pb-4">
        <PhoneScreen><TodayScreen oz={GOAL_OZ} goal={GOAL_OZ} streak={4} avg={94} expectedFrac={0.7} showWeek week={WEEK} /></PhoneScreen>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Crew: the real leaderboard                                       */
/* ------------------------------------------------------------------ */

export function Crew() {
  const [climbed, setClimbed] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => { setClimbed(true); feedback("pop", [15, 40, 15]); }, 1800);
    return () => window.clearTimeout(t);
  }, []);
  const rows: BoardRow[] = useMemo(() => {
    const base: BoardRow[] = [
      { id: "s", name: "Sam Carter", username: "samc", oz: 96, pct: 96 },
      { id: "p", name: "Priya Shah", username: "priya", oz: 88, pct: 88 },
      { id: "m", name: "Marcus Lee", username: "marcus", oz: 74, pct: 74 },
      { id: "y", name: "Alex Rivera", username: "alex", oz: climbed ? 104 : 62, pct: climbed ? 104 : 62, me: true },
    ];
    return base.sort((a, b) => b.pct - a.pct);
  }, [climbed]);
  return (
    <div className="relative flex h-full flex-col px-6 pt-6">
      <Eyebrow>Better together</Eyebrow>
      <h2 className={`${display} mt-2 text-[10vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-5xl`}>
        <KineticLine text="Bring your crew. Then beat them." delay={0.1} stagger={0.07} />
      </h2>
      <p className="mt-2 text-[15px] text-white/65">Leaderboards, groups, challenges and nudges when a friend falls behind.</p>
      <div className="relative mt-3 flex-1 pb-4">
        <PhoneScreen activeTab="Crew"><CrewScreen rows={rows} /></PhoneScreen>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Coach: the real chat screen                                         */
/* ------------------------------------------------------------------ */

const CHAT: ChatLine[] = [
  { role: "user", content: "When do I usually fall behind?" },
  { role: "assistant", content: "Afternoons. You average 18 oz between noon and 4 PM, about half your morning pace. A bottle at 1 PM would keep you on track." },
];

export function Coach() {
  const [shown, setShown] = useState(0);
  const [thinking, setThinking] = useState(false);
  useEffect(() => {
    const t1 = window.setTimeout(() => { setShown(1); sfx("pop"); }, 700);
    const t2 = window.setTimeout(() => setThinking(true), 1300);
    const t3 = window.setTimeout(() => { setThinking(false); setShown(2); feedback("drop", 14); }, 2800);
    return () => [t1, t2, t3].forEach(clearTimeout);
  }, []);
  return (
    <div className="relative flex h-full flex-col px-6 pt-6">
      <Eyebrow>Meet Fathom</Eyebrow>
      <h2 className={`${display} mt-2 text-[10vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-5xl`}>
        <KineticLine text="It learns your habits." delay={0.1} stagger={0.07} />
      </h2>
      <p className="mt-2 text-[15px] text-white/65">Ask anything. Your goal adapts to workouts, sauna, sleep, heat and coffee.</p>
      <div className="relative mt-3 flex-1 pb-4">
        <PhoneScreen activeTab="Profile"><CoachScreen lines={CHAT.slice(0, shown)} thinking={thinking} /></PhoneScreen>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Finale                                                          */
/* ------------------------------------------------------------------ */

export function Finale({ onFinish }: SceneProps) {
  useEffect(() => { sfx("success"); }, []);
  const line = "Your first 100 oz day starts now. Let's go get it.";

  return (
    <div className="relative flex h-full flex-col items-center justify-center px-7 text-center">
      <Bubbles count={30} seed={99} />
      <Burst key="finale" count={90} spread={360} seed={77} />

      <motion.div
        initial={{ scale: 0, rotate: -30 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 12 }}
        className="flex h-24 w-24 items-center justify-center rounded-[30px] bg-gradient-to-br from-cyan-200 to-cyan-500 shadow-[0_0_80px_rgba(34,211,238,0.6)]"
      >
        <svg viewBox="0 0 24 32" className="h-12 w-10 fill-[#04131a]">
          <path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" />
        </svg>
      </motion.div>

      <h2 className={`${display} mt-8 text-[15vw] font-extrabold leading-[0.88] tracking-[-0.05em] text-white sm:text-8xl`}>
        <KineticLine text="Let's fill" delay={0.3} stagger={0.12} />
        <br />
        <KineticLine
          text="the tank."
          delay={0.55}
          stagger={0.12}
          className="bg-gradient-to-r from-cyan-200 via-cyan-300 to-emerald-300 bg-clip-text text-transparent"
        />
      </h2>

      <motion.p
        className="mt-5 max-w-xs text-lg text-white/80"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.1 }}
      >
        {line}
      </motion.p>

      <motion.div
        className="mt-10 w-full max-w-sm"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.4, type: "spring" }}
      >
        <Link
          href="/get-started"
          onClick={(event) => {
            event.stopPropagation();
            onFinish();
          }}
          className="group relative block overflow-hidden rounded-2xl bg-white py-5 text-xl font-extrabold text-[#04131a] shadow-[0_20px_60px_rgba(34,211,238,0.45)] transition active:scale-[0.97]"
        >
          <motion.span
            className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-200/70 to-transparent"
            animate={{ x: ["-120%", "420%"] }}
            transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut" }}
          />
          <span className="relative">Get my goal</span>
        </Link>
        <p className="mt-4 text-sm text-white/50">
          Free, and takes under a minute.{" "}
          <Link
            href="/login"
            onClick={(event) => {
              event.stopPropagation();
              onFinish();
            }}
            className="font-semibold text-cyan-300"
          >
            I already have an account
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
