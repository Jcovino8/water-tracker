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

export type OnboardingData = { ozToday: number };

export type SceneProps = {
  data: OnboardingData;
  setData: (data: OnboardingData) => void;
  onDone: () => void;
  onNext: () => void;
  onFinish: () => void;
};

const OZ_PER_GLASS = 8;
const POUR_MAX_OZ = 80;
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
/* 1. Pour check: drag the glass to today's intake                    */
/* ------------------------------------------------------------------ */

function pourCaption(oz: number) {
  if (oz === 0) return "Bone dry. We've all been there.";
  if (oz < 16) return "A few sips. The day is young... right?";
  if (oz < 32) return "A glass or two. Most people stall right here.";
  if (oz < 56) return "Respectable. Let's see how it stacks up.";
  return "Look at you. Let's make sure it sticks.";
}

export function PourCheck({ data, setData, onDone }: SceneProps) {
  const [touched, setTouched] = useState(false);
  const oz = data.ozToday;
  const glasses = Math.round((oz / OZ_PER_GLASS) * 2) / 2;

  function setFromPointer(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = 1 - (event.clientY - rect.top) / rect.height;
    const next = Math.round(Math.max(0, Math.min(1, ratio)) * POUR_MAX_OZ / 4) * 4;
    if (next !== oz) haptic(6);
    setData({ ozToday: next });
    setTouched(true);
  }

  return (
    <div className="relative flex h-full flex-col px-7 pt-6">
      <Eyebrow>Be honest</Eyebrow>
      <h2 className={`${display} mt-3 text-[9.5vw] font-extrabold leading-[1] tracking-[-0.03em] text-white sm:text-5xl`}>
        <KineticLine text="How much have you had today?" delay={0.15} stagger={0.06} />
      </h2>

      <div className="flex flex-1 items-center justify-center gap-6">
        <motion.div
          initial={{ opacity: 0, y: 40, rotate: -6 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.5, type: "spring", stiffness: 120, damping: 14 }}
          className="relative h-[42vh] max-h-80 w-40 cursor-ns-resize touch-none select-none"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (event.buttons > 0) setFromPointer(event);
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {/* Tapered glass */}
          <div
            className="absolute inset-0 overflow-hidden border-x-[3px] border-b-[3px] border-white/40 bg-white/[0.04] backdrop-blur-sm"
            style={{ clipPath: "polygon(0 0, 100% 0, 88% 100%, 12% 100%)", borderRadius: "0 0 18px 18px" }}
          >
            <Liquid level={oz / POUR_MAX_OZ} />
            <div className="absolute inset-y-0 left-3 w-2 rounded-full bg-white/20" />
          </div>
          <div
            className="pointer-events-none absolute inset-0 border-x-[3px] border-white/50"
            style={{ clipPath: "polygon(0 0, 100% 0, 88% 100%, 12% 100%)" }}
          />
          {!touched && (
            <motion.div
              className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 flex-col items-center text-white/80"
              animate={{ y: [20, -30, 20] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            >
              <span className="h-10 w-10 rounded-full border-2 border-white/80 bg-white/20" />
              <span className="mt-2 whitespace-nowrap text-xs font-semibold">Drag to fill</span>
            </motion.div>
          )}
        </motion.div>

        <div className="w-28">
          <p className={`${display} text-6xl font-extrabold tabular-nums text-white`}>{oz}</p>
          <p className="text-sm font-semibold uppercase tracking-widest text-cyan-300">oz</p>
          <p className="mt-2 text-sm text-white/60">
            ~{glasses} {glasses === 1 ? "glass" : "glasses"}
          </p>
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={POUR_MAX_OZ}
        step={4}
        value={oz}
        onChange={(event) => {
          setData({ ozToday: Number(event.target.value) });
          setTouched(true);
        }}
        onClick={(event) => event.stopPropagation()}
        aria-label="Ounces of water you've had today"
        className="sr-only"
      />

      <div className="pb-6 text-center">
        <AnimatePresence mode="wait">
          <motion.p
            key={pourCaption(oz)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="h-6 text-base text-cyan-100"
          >
            {touched ? pourCaption(oz) : "Drag the glass up or down."}
          </motion.p>
        </AnimatePresence>
        <motion.button
          type="button"
          disabled={!touched}
          onClick={(event) => {
            event.stopPropagation();
            haptic([10, 40, 20]);
            onDone();
          }}
          whileTap={{ scale: 0.96 }}
          className="mt-5 w-full rounded-2xl bg-white py-4 text-lg font-bold text-[#05080b] transition disabled:opacity-25"
        >
          Lock it in
        </motion.button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Reality check: you vs. the average                              */
/* ------------------------------------------------------------------ */

export function Reality({ data }: SceneProps) {
  const you = data.ozToday;
  const headline =
    you < AVERAGE_OZ
      ? "You're under the national average."
      : you < GOAL_OZ
        ? "You're beating the average."
        : "You're crushing it.";
  const kicker =
    you < AVERAGE_OZ
      ? "And the average is already low."
      : you < GOAL_OZ
        ? "Bad news: the average is a really low bar."
        : "Now imagine doing it every single day.";

  const rows = [
    { label: "You, so far", oz: you, color: "from-cyan-300 to-cyan-500", glow: true },
    { label: "Average US adult, all day", oz: AVERAGE_OZ, color: "from-rose-300 to-rose-500" },
    { label: "Four Tally bottles", oz: GOAL_OZ, color: "from-emerald-300 to-emerald-500" },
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
          {cleared ? "Tally doesn't nag. It just counts." : "Every other water app: nag, nag, nag."}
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
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring" }}
                className="flex h-full flex-col items-center justify-center text-center"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-400/20 text-2xl text-emerald-300">
                  ✓
                </span>
                <p className="mt-3 text-sm text-white/70">Peace and quiet.</p>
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
  const [phase, setPhase] = useState<"idle" | "moving" | "contact" | "leaving">("idle");
  const [contactId, setContactId] = useState(0);
  const done = oz >= GOAL_OZ;
  const busy = phase !== "idle";

  function tap(event: React.MouseEvent) {
    event.stopPropagation();
    if (done || busy) return;
    setPhase("moving");
  }

  // The phone's arrival drives the log, like a real NFC read.
  function onPhoneArrived() {
    if (phase !== "moving") return;
    setPhase("contact");
    setContactId((current) => current + 1);
    const next = Math.min(oz + BOTTLE_OZ, GOAL_OZ);
    setOz(next);
    haptic(next >= GOAL_OZ ? [30, 60, 30, 60, 80] : [18, 30, 18]);
    window.setTimeout(() => {
      setPhase("leaving");
      if (next >= GOAL_OZ) onDone();
    }, 750);
  }

  const phoneAway = { x: 56, y: 44, rotate: -26 };
  const phoneTouch = { x: 0, y: 0, rotate: -40 };

  return (
    <div className="relative flex h-full flex-col items-center px-7 pt-6 text-center">
      <Eyebrow>Meet Tally</Eyebrow>
      <h2 className={`${display} mt-3 text-[14vw] font-extrabold leading-[0.9] tracking-[-0.05em] text-white sm:text-7xl`}>
        <KineticLine text="Sip. Tap. Track." delay={0.1} stagger={0.14} />
      </h2>
      <AnimatePresence mode="wait">
        <motion.p
          key={done ? "done" : oz === 0 ? "start" : "going"}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="mt-3 h-6 text-base text-white/70"
        >
          {done
            ? "Goal crushed. A whole day, in four taps."
            : oz === 0
              ? "Tap your phone to the cap. Try it."
              : "Logged. No typing, no menus. Again."}
        </motion.p>
      </AnimatePresence>

      <button
        type="button"
        onClick={tap}
        aria-label={`Tap your phone to the bottle to log ${BOTTLE_OZ} ounces`}
        className="relative mt-2 w-full flex-1 cursor-pointer touch-manipulation outline-none"
      >
        <div className="absolute left-1/2 top-1/2 h-[330px] w-[300px] -translate-x-1/2 -translate-y-1/2">
          {/* Bottle */}
          <div className="absolute bottom-0 left-6 flex flex-col items-center">
            {/* Cap with NFC chip */}
            <div className="relative z-10 flex h-12 w-[88px] items-center justify-center rounded-t-xl rounded-b-sm bg-gradient-to-b from-slate-200 to-slate-400">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0b1118] ring-2 ring-cyan-300/60">
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-cyan-300" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M8.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M12 6a8.5 8.5 0 0 1 0 12" />
                  <path d="M15.5 3.5a12 12 0 0 1 0 17" />
                </svg>
              </div>
              <span className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-slate-500/40" />
              {/* Contact rings radiate from the chip */}
              <AnimatePresence>
                {phase === "contact" &&
                  [0, 0.12, 0.24].map((delay) => (
                    <motion.span
                      key={`${contactId}-${delay}`}
                      className="pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-300"
                      initial={{ scale: 0.3, opacity: 1 }}
                      animate={{ scale: 4.5, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ delay, duration: 0.9, ease: "easeOut" }}
                    />
                  ))}
              </AnimatePresence>
            </div>
            <motion.div
              className="relative -mt-0.5 h-[220px] w-[120px] overflow-hidden rounded-b-[34px] rounded-t-[20px] border-[3px] border-white/35 bg-white/[0.05] backdrop-blur"
              animate={
                done
                  ? { borderColor: "rgba(110,231,183,0.9)", boxShadow: "0 0 70px rgba(110,231,183,0.55)" }
                  : { boxShadow: `0 0 ${20 + oz / 2}px rgba(34,211,238,${0.15 + oz / 300})` }
              }
            >
              <Liquid
                level={oz / GOAL_OZ}
                colorFrom={done ? "#6ee7b7" : "#67e8f9"}
                colorTo={done ? "#059669" : "#0e7490"}
              />
              {oz > 0 && <Bubbles count={8} seed={oz} />}
              <div className="absolute inset-y-4 left-3 w-2 rounded-full bg-white/20" />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <motion.span
                  key={oz}
                  initial={{ scale: 1.5 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 300, damping: 12 }}
                  className={`${display} text-4xl font-extrabold tabular-nums text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.5)]`}
                >
                  {oz}
                </motion.span>
                <span className="text-xs font-bold text-white/80">/ {GOAL_OZ} oz</span>
              </div>
            </motion.div>
          </div>

          {/* Phone: its top edge (where the NFC antenna lives) meets the cap */}
          <motion.div
            className="absolute left-[100px] top-[66px] z-20 h-[190px] w-[96px] origin-top-left"
            initial={phoneAway}
            animate={phase === "moving" || phase === "contact" ? phoneTouch : phoneAway}
            transition={
              phase === "moving"
                ? { type: "spring", stiffness: 260, damping: 20 }
                : { type: "spring", stiffness: 140, damping: 18 }
            }
            onAnimationComplete={() => {
              if (phase === "moving") onPhoneArrived();
              if (phase === "leaving") setPhase("idle");
            }}
          >
            <motion.div
              className="h-full w-full rounded-[22px] border-[3px] border-slate-500 bg-[#0b1118] p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
              animate={phase === "idle" && !done ? { y: [0, -6, 0] } : { y: 0 }}
              transition={{ duration: 2, repeat: phase === "idle" && !done ? Infinity : 0, ease: "easeInOut" }}
            >
              <div className="relative flex h-full w-full flex-col items-center overflow-hidden rounded-[16px] bg-gradient-to-b from-[#14202c] to-[#0a1016]">
                <div className="mt-1.5 h-2.5 w-9 rounded-full bg-black" />
                <AnimatePresence>
                  {phase === "contact" || (phase === "leaving" && oz > 0) ? (
                    <motion.div
                      key={`logged-${contactId}`}
                      initial={{ opacity: 0, scale: 0.6, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ type: "spring", stiffness: 500, damping: 24 }}
                      className="absolute inset-x-0 bottom-0 top-5 flex flex-col items-center justify-center px-1"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-sm font-black text-[#04131a]">
                        ✓
                      </span>
                      <span className={`${display} mt-1.5 text-lg font-extrabold leading-none text-white`}>+{BOTTLE_OZ} oz</span>
                      <span className="mt-1 whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-white/50">Total {oz} oz</span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="ready"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, transition: { duration: 0.08 } }}
                      className="absolute inset-x-0 bottom-0 top-5 flex flex-col items-center justify-center px-1"
                    >
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-200 to-cyan-500">
                        <svg viewBox="0 0 24 32" className="h-3.5 w-3 fill-[#04131a]">
                          <path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" />
                        </svg>
                      </span>
                      <span className="mt-2 text-[10px] font-semibold leading-tight text-white/80">
                        {done ? "Goal hit" : "Ready to scan"}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>

          {done && <Burst key="goal" count={70} spread={300} seed={42} />}
        </div>
      </button>

      <div className="w-full pb-6 pt-2">
        <AnimatePresence mode="wait">
          {done ? (
            <motion.button
              key="next"
              type="button"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.9 }}
              whileTap={{ scale: 0.96 }}
              onClick={(event) => {
                event.stopPropagation();
                onNext();
              }}
              className="w-full rounded-2xl bg-white py-4 text-lg font-extrabold text-[#04131a] shadow-[0_15px_50px_rgba(255,255,255,0.25)]"
            >
              Keep going
            </motion.button>
          ) : (
            <motion.p key="hint" exit={{ opacity: 0 }} className="text-sm text-white/60">
              A Tally chip on your bottle cap. Every refill is one tap of your phone.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Progress: trends and achievements                               */
/* ------------------------------------------------------------------ */

const WEEK = [
  { day: "M", oz: 62 },
  { day: "T", oz: 78 },
  { day: "W", oz: 96 },
  { day: "T", oz: 104 },
  { day: "F", oz: 106 },
  { day: "S", oz: 112 },
  { day: "S", oz: 120 },
];

const BADGES = [
  { title: "First log", from: "from-sky-300", to: "to-blue-500", glyph: "1" },
  { title: "First goal day", from: "from-amber-200", to: "to-orange-500", glyph: "1st" },
  { title: "1000 oz club", from: "from-fuchsia-300", to: "to-purple-600", glyph: "1k" },
  { title: "Above and beyond", from: "from-emerald-200", to: "to-teal-500", glyph: "+" },
];

export function Progress() {
  const chartMax = 130;
  const goalPct = (GOAL_OZ / chartMax) * 100;

  useEffect(() => {
    const timers = BADGES.map((_, index) =>
      window.setTimeout(() => haptic(14), 2600 + index * 450),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Eyebrow>Watch it add up</Eyebrow>
      <h2 className={`${display} mt-3 text-[11vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-6xl`}>
        <KineticLine text="See the trend. Earn the badges." delay={0.1} stagger={0.07} />
      </h2>

      {/* Weekly trend */}
      <motion.div
        className="mt-6 rounded-3xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, type: "spring" }}
      >
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold text-white/80">This week</span>
          <motion.span
            className="rounded-full bg-amber-300/15 px-2.5 py-1 text-xs font-bold text-amber-200"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 2.1, type: "spring", stiffness: 400 }}
          >
            <CountUp to={4} delay={2.1} duration={0.6} />-day goal streak
          </motion.span>
        </div>
        <div className="relative mt-4 h-32">
          <motion.div
            className="absolute inset-x-0 border-t-2 border-dashed border-white/30"
            style={{ bottom: `${goalPct}%` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.6, duration: 0.6 }}
          >
            <span className="absolute -top-5 left-0 text-[10px] font-semibold uppercase tracking-wider text-white/50">
              Goal {GOAL_OZ} oz
            </span>
          </motion.div>
          <div className="absolute inset-0 flex items-end gap-2">
            {WEEK.map((entry, index) => {
              const hit = entry.oz >= GOAL_OZ;
              return (
                <div key={index} className="flex h-full flex-1 flex-col justify-end">
                  <motion.div
                    className={`w-full rounded-t-lg bg-gradient-to-t ${hit ? "from-emerald-500 to-emerald-300 shadow-[0_0_20px_rgba(110,231,183,0.5)]" : "from-cyan-600 to-cyan-300"}`}
                    initial={{ height: 0 }}
                    animate={{ height: `${(entry.oz / chartMax) * 100}%` }}
                    transition={{ delay: 0.8 + index * 0.13, type: "spring", stiffness: 120, damping: 15 }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          {WEEK.map((entry, index) => (
            <span key={index} className="flex-1 text-center text-[11px] font-semibold text-white/50">
              {entry.day}
            </span>
          ))}
        </div>
        <motion.p
          className="mt-3 text-sm text-white/70"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.9 }}
        >
          Up <span className="font-bold text-emerald-300">+58 oz</span> a day since Monday
        </motion.p>
      </motion.div>

      {/* Achievements */}
      <div className="mt-4 grid grid-cols-4 gap-2">
        {BADGES.map((badge, index) => (
          <motion.div
            key={badge.title}
            className="relative flex flex-col items-center gap-2 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] px-1.5 py-3"
            initial={{ opacity: 0.35, scale: 0.92, filter: "grayscale(1)" }}
            animate={{ opacity: 1, scale: [0.92, 1.08, 1], filter: "grayscale(0)" }}
            transition={{ delay: 2.6 + index * 0.45, duration: 0.5 }}
          >
            <motion.span
              className={`${display} flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${badge.from} ${badge.to} text-base font-extrabold text-black/70 shadow-lg`}
              initial={{ rotate: -25 }}
              animate={{ rotate: 0 }}
              transition={{ delay: 2.6 + index * 0.45, type: "spring", stiffness: 300 }}
            >
              {badge.glyph}
            </motion.span>
            <span className="text-center text-[11px] font-bold leading-tight text-white">{badge.title}</span>
            {/* Shine sweep on unlock */}
            <motion.span
              className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent"
              initial={{ x: "-150%" }}
              animate={{ x: "350%" }}
              transition={{ delay: 2.75 + index * 0.45, duration: 0.8 }}
            />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Crew: climb the leaderboard                                     */
/* ------------------------------------------------------------------ */

export function Crew() {
  const [climbed, setClimbed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setClimbed(true);
      haptic([15, 40, 15]);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, []);

  const friends = useMemo(
    () => [
      { name: "Sam", oz: 548, color: "from-amber-300 to-orange-500" },
      { name: "Priya", oz: 497, color: "from-fuchsia-300 to-purple-500" },
      { name: "Marcus", oz: 455, color: "from-lime-300 to-green-500" },
    ],
    [],
  );
  const youOz = climbed ? 612 : 410;
  const rows = [...friends, { name: "You", oz: youOz, color: "from-cyan-200 to-cyan-500", you: true }].sort(
    (a, b) => b.oz - a.oz,
  );

  return (
    <div className="relative flex h-full flex-col justify-center px-7">
      <Eyebrow>Better together</Eyebrow>
      <h2 className={`${display} mt-3 text-[11vw] font-extrabold leading-[0.95] tracking-[-0.04em] text-white sm:text-6xl`}>
        <KineticLine text="Bring your crew. Then beat them." delay={0.1} stagger={0.07} />
      </h2>

      <div className="mt-8 grid gap-2.5">
        {rows.map((row, index) => (
          <motion.div
            key={row.name}
            layout
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className={`flex items-center gap-3 rounded-2xl border p-3 ${
              "you" in row
                ? "border-cyan-300/60 bg-cyan-300/10 shadow-[0_0_40px_rgba(103,232,249,0.25)]"
                : "border-white/10 bg-white/[0.04]"
            }`}
          >
            <span className={`${display} w-6 text-center text-xl font-extrabold text-white/80`}>{index + 1}</span>
            <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br ${row.color} text-sm font-black text-black/70`}>
              {row.name[0]}
            </span>
            <span className={`flex-1 font-semibold ${"you" in row ? "text-white" : "text-white/75"}`}>{row.name}</span>
            <span className="tabular-nums text-white/90">
              {"you" in row ? <CountUp key={youOz} to={youOz} duration={0.9} /> : row.oz} oz
            </span>
            {"you" in row && climbed && (
              <motion.span
                initial={{ scale: 0, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.5, type: "spring", stiffness: 400 }}
                className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black"
              >
                #1
              </motion.span>
            )}
          </motion.div>
        ))}
      </div>

      <motion.p
        className="mt-6 text-lg text-white/70"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2.6 }}
      >
        Weekly leaderboards, streaks, achievements, and a daily pace built around when you wake up and go to bed.
      </motion.p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Finale                                                          */
/* ------------------------------------------------------------------ */

export function Finale({ data, onFinish }: SceneProps) {
  const toGo = Math.max(GOAL_OZ - data.ozToday, 0);
  const line =
    toGo === 0
      ? "You already crushed today. Let's make it every day."
      : `You're ${toGo} oz from a 100 oz day. Let's go get it.`;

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
          href="/login?mode=signup"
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
          <span className="relative">Create my account</span>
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
