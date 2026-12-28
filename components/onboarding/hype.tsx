"use client";

// The intro "hype video": a fixed, beat-timed sequence of shots, styled after Frenzy's cinematic
// opener: huge full-bleed type that slams in on the beat, problem → turn → product, punchy
// "X, not Y" taglines, hard push transitions in every direction, then the logo hit.
// Every shot gets `b`: the current beat relative to the shot's start (half-beat resolution), so all
// motion is locked to the soundtrack in lib/hype-music.ts.

import { AnimatePresence, motion, type TargetAndTransition } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { haptic } from "@/lib/feedback";
import { Burst, SourceLink } from "./fx";
import { CoachScreen, CrewScreen, GoalScreen, PhoneScreen, TodayScreen, TrendsScreen, type BoardRow } from "./app-preview";
import { BEAT, DROP, LOGO_BEAT } from "@/lib/hype-music";
import { FathomMark } from "@/components/fathom-logo";

export type Dir = "left" | "right" | "up" | "down" | "zoom";
export type ShotProps = { b: number };
export type Shot = { id: string; start: number; from: Dir; bg: string; Component: (p: ShotProps) => ReactNode };

/** The player's audio clock (seconds since the track started). Set by app/welcome so real footage stays frame-locked to the music. */
let clockFn: () => number = () => 0;
export function setHypeClock(fn: () => number) { clockFn = fn; }

/** The player's audio output, so in-video tap sounds share the soundtrack's context (a second
 *  AudioContext can interrupt the music on iPhone). */
let audioFn: () => { ctx: AudioContext; gain: GainNode } | null = () => null;
export function setHypeAudio(fn: typeof audioFn) { audioFn = fn; }
function blip(notes: number[], step = 0.07) {
  const a = audioFn();
  if (!a) return;
  const t0 = a.ctx.currentTime;
  notes.forEach((f, i) => {
    const t = t0 + i * step, o = a.ctx.createOscillator(), g = a.ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(a.gain); o.start(t); o.stop(t + 0.2);
  });
}

export const hype = "font-[family-name:var(--font-hype)] uppercase leading-[0.86] tracking-[-0.01em]";
const H1 = `${hype} text-[clamp(64px,22vw,150px)]`;
const H2 = `${hype} text-[clamp(44px,14vw,96px)]`;
const H3 = `${hype} text-[clamp(30px,9vw,60px)]`;

const slamIn: Record<Dir, TargetAndTransition> = {
  zoom: { scale: 2.4, opacity: 0, filter: "blur(14px)" },
  left: { x: "-60%", opacity: 0, skewX: 12 },
  right: { x: "60%", opacity: 0, skewX: -12 },
  up: { y: "70%", opacity: 0 },
  down: { y: "-70%", opacity: 0 },
};
const spring = { type: "spring" as const, stiffness: 520, damping: 30, mass: 0.8 };

/** A line that slams in when `on` turns true. */
function Slam({ on, from = "zoom", className = "", children }: { on: boolean; from?: Dir; className?: string; children: ReactNode }) {
  return (
    <motion.div className={className} initial={false}
      animate={on ? { scale: 1, x: 0, y: 0, skewX: 0, opacity: 1, filter: "blur(0px)" } : slamIn[from]}
      transition={spring}>
      {children}
    </motion.div>
  );
}

/** Thin footnote with the study behind a number. */
function Cite({ href, children }: { href: string; children: ReactNode }) {
  return <div className="absolute inset-x-0 bottom-3 text-center"><SourceLink href={href}>{children}</SourceLink></div>;
}

/** Outline "echo" behind huge type, for depth. */
function Echo({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`relative inline-block ${className}`}>
      <span aria-hidden className="absolute inset-0 translate-x-[6px] translate-y-[6px] text-transparent [-webkit-text-stroke:2px_rgba(58,127,179,0.25)]">{text}</span>
      <span className="relative">{text}</span>
    </span>
  );
}

const Center = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`relative flex h-full flex-col items-center justify-center px-6 text-center ${className}`}>{children}</div>
);

/* ---------------------------------------------------------------- Shared: real footage */

/** A muted clip slaved to the audio clock: `offset` seconds into the file plays when the shot starts. */
function Footage({ src, start, offset = 0, className = "" }: { src: string; start: number; offset?: number; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    const want = () => offset + (clockFn() - start * BEAT);
    const sync = () => {
      const t = want();
      if (t >= 0 && v.duration && t < v.duration - 0.05) {
        if (Math.abs(v.currentTime - t) > 0.12) v.currentTime = t;
        if (v.paused) void v.play().catch(() => {});
      } else if (!v.paused && v.duration && t >= v.duration - 0.05) v.pause(); // hold the last frame
      raf = requestAnimationFrame(sync);
    };
    v.currentTime = Math.max(0, want());
    raf = requestAnimationFrame(sync);
    return () => { cancelAnimationFrame(raf); v.pause(); };
  }, [start, offset]);
  return <video ref={video} src={src} muted playsInline preload="auto" className={`absolute inset-0 h-full w-full object-cover ${className}`} />;
}

/** Full-bleed footage shot: video, a dark gradient for legibility, white type on top. */
function FootageShot({ src, start, offset, children, cite, overlay }: { src: string; start: number; offset?: number; children: ReactNode; cite?: ReactNode; overlay?: ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <Footage src={src} start={start} offset={offset} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40" />
      {overlay}
      <div className="absolute inset-x-0 bottom-[12%] z-10 px-6 text-center text-white">{children}</div>
      {cite && <div className="absolute inset-x-0 bottom-4 z-20 text-center [&_a]:text-white/70">{cite}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- Act 1: the problem */

const SLUMP_START = 0;
function Slump({ b }: ShotProps) {
  const older = b >= 8;
  return (
    <FootageShot src="/intro/ai-slump.mp4" start={SLUMP_START}
      cite={older
        ? <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/32224908/">NHANES 2009–12, Nutrients 2020</SourceLink>
        : <SourceLink href="https://pubmed.ncbi.nlm.nih.gov/27401419/">NHANES 2009–12, Ann Fam Med 2016</SourceLink>}>
      <AnimatePresence mode="wait">
        {!older ? (
          <motion.div key="a" exit={{ opacity: 0, y: -30, transition: { duration: 0.18 } }}>
            <Slam on={b >= 0.5} className={`${hype} text-[clamp(96px,34vw,220px)] drop-shadow-[0_6px_30px_rgba(0,0,0,0.5)]`}>1 in 3</Slam>
            <Slam on={b >= 2} from="right" className={`${H3} mt-3 text-cyan-200`}>adults run low</Slam>
            <Slam on={b >= 3} from="left" className={`${H3}`}>on water.</Slam>
          </motion.div>
        ) : (
          <motion.div key="b">
            <Slam on={b >= 8} from="up" className={`${H3} text-white/80`}>Past 50?</Slam>
            <Slam on={b >= 9} className={`${hype} mt-1 whitespace-nowrap text-[clamp(72px,25vw,160px)] text-[#ff9aa5] drop-shadow-[0_6px_30px_rgba(0,0,0,0.5)]`}>7 in 10.</Slam>
            <Slam on={b >= 11} from="right" className={`${H3} mt-3`}>Most never notice.</Slam>
          </motion.div>
        )}
      </AnimatePresence>
    </FootageShot>
  );
}

/** Real coverage, quoted verbatim with outlet and date. */
const HEADLINES: { outlet: string; date: string; title: string; href: string; tint: string }[] = [
  { outlet: "CNN Health", date: "Jan 2, 2023", title: "Hydration can significantly impact your physical health, study finds", href: "https://www.cnn.com/2023/01/02/health/hydration-disease-aging-death-risk-study-wellness/index.html", tint: "#cc0000" },
  { outlet: "National Institutes of Health", date: "Jan 2, 2023", title: "Good hydration linked to healthy aging", href: "https://www.nhlbi.nih.gov/news/2023/good-hydration-linked-healthy-aging", tint: "#20558a" },
  { outlet: "Medical News Today", date: "2012", title: "Our moods affected by even mild dehydration", href: "https://www.medicalnewstoday.com/releases/241890", tint: "#0e7c6b" },
];
function Headlines({ b }: ShotProps) {
  return (
    <Center className="justify-start pt-[6vh]">
      <Slam on={b >= 0} from="up" className={`${hype} text-[clamp(26px,7.5vw,50px)] text-ink-2`}>And it&apos;s making news.</Slam>
      <div className="relative mt-6 w-full max-w-sm">
        {HEADLINES.map((h, i) => (
          <motion.a key={h.href} href={h.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto relative mb-3 block rounded-[18px] bg-white p-4 text-left shadow-[0_14px_40px_rgba(35,38,58,0.16)]"
            initial={{ y: 120, opacity: 0, rotate: 0 }}
            animate={b >= 0.5 + i * 2 ? { y: 0, opacity: 1, rotate: [-2.5, 1.5, -1][i] } : { y: 120, opacity: 0 }}
            transition={spring}>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm" style={{ background: h.tint }} />
              <span className="text-[12px] font-bold uppercase tracking-wide" style={{ color: h.tint }}>{h.outlet}</span>
              <span className="ml-auto text-[11px] text-ink-3">{h.date}</span>
            </div>
            <p className="mt-1.5 font-serif text-[19px] font-semibold leading-snug text-[#15171c]">{h.title}</p>
          </motion.a>
        ))}
      </div>
    </Center>
  );
}

/* ---------------------------------------------------------------- Act 2: what it does to you */

const LINKED = ["Heart failure.", "Stroke.", "Diabetes.", "Dementia."];
function Effects({ b }: ShotProps) {
  const fog = b >= 9;
  if (fog) {
    return (
      <Center>
        <Slam on from="up" className={`${hype} text-[clamp(26px,7.5vw,50px)] text-ink-2`}>Even ~1.5% low on water</Slam>
        <Slam on={b >= 9.75} className={`${H1} text-[#c85660]`}>headaches,</Slam>
        <Slam on={b >= 10.75} from="right" className={`${H1} text-ink`}>fatigue,</Slam>
        <Slam on={b >= 11.75} from="left" className={`${H1} text-ink`}>fog.</Slam>
        <Cite href="https://pubmed.ncbi.nlm.nih.gov/22190027/">Armstrong et al., J Nutr 2012</Cite>
      </Center>
    );
  }
  const i = Math.floor((b - 1) / 1.5);
  return (
    <Center>
      <Slam on={b >= 0} from="up" className={`${hype} text-[clamp(26px,7.5vw,50px)] text-ink-2`}>Over the years, it&apos;s linked to</Slam>
      <div className="mt-4 h-[clamp(90px,26vw,170px)]">
        <AnimatePresence mode="popLayout">
          {i >= 0 && i < LINKED.length && (
            <motion.div key={LINKED[i]} className={`${H2} ${i % 2 ? "text-[#c85660]" : "text-ink"}`}
              initial={slamIn[i % 2 ? "right" : "left"]} animate={{ scale: 1, x: 0, y: 0, skewX: 0, opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.7, filter: "blur(8px)", transition: { duration: 0.12 } }} transition={spring}>
              {LINKED[i]}
            </motion.div>
          )}
          {i >= LINKED.length && (
            <motion.div key="risk" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
              <p className={`${H2} text-[#c85660]`}>+39% risk</p>
              <p className={`${hype} text-[clamp(24px,7vw,46px)] text-ink`}>of chronic disease</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <Cite href="https://pubmed.ncbi.nlm.nih.gov/36599719/">NIH study, eBioMedicine 2023 (15,752 adults, 25 yrs)</Cite>
    </Center>
  );
}

/* ---------------------------------------------------------------- Act 3: why it's hard */

const FACTORS = ["Your body", "Workouts", "Heat", "Sleep", "Coffee", "Alcohol"];
function HowMuch({ b }: ShotProps) {
  const myth = b >= 4.5;
  return (
    <Center>
      <Slam on={b >= 0} from="left" className={`${H3} text-ink-2`}>So how much do</Slam>
      <Slam on={b >= 1} className={`${H1} text-hydro`}>you need?</Slam>
      <div className="mt-5 flex max-w-xs flex-wrap justify-center gap-2">
        {FACTORS.map((f, k) => (
          <motion.span key={f} className="rounded-full bg-white/70 px-3.5 py-1.5 text-[14px] font-semibold text-ink shadow-[0_6px_18px_rgba(35,38,58,0.08)]"
            initial={{ scale: 0, opacity: 0 }} animate={b >= 1.75 + k * 0.4 ? { scale: 1, opacity: 1, rotate: [0, k % 2 ? 4 : -4, 0] } : { scale: 0, opacity: 0 }}
            transition={spring}>{f}</motion.span>
        ))}
      </div>
      <div className="relative mt-6 h-[clamp(60px,18vw,110px)]">
        <Slam on={myth} from="down" className={`${H2} text-ink/30 line-through decoration-[#c85660] decoration-[6px]`}>8 glasses</Slam>
      </div>
      <Slam on={b >= 5.5} className={`${H3} text-[#c85660]`}>has no proof behind it.</Slam>
      <Cite href="https://pubmed.ncbi.nlm.nih.gov/12376390/">Valtin, Am J Physiol 2002</Cite>
    </Center>
  );
}

const TYPE_STEPS = ["Open app", "Pick a cup", "Type 12 oz", "Save", "Repeat ×8"];
/** Manual logging is tedious; smart bottles are heavy and need charging. */
function Tedious({ b }: ShotProps) {
  const bottle = b >= 4;
  const shown = Math.min(TYPE_STEPS.length, Math.max(0, Math.floor(b * 1.6) + 1));
  const charge = Math.max(0, 1 - Math.max(0, b - 5) / 2); // battery drains, then dies
  return (
    <Center>
      <AnimatePresence mode="wait">
        {!bottle ? (
          <motion.div key="type" className="flex w-full flex-col items-center" exit={{ x: -300, opacity: 0, transition: { duration: 0.18 } }}>
            <Slam on from="up" className={`${H3} text-ink-2`}>Log it by hand?</Slam>
            <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
              {TYPE_STEPS.map((t, i) => (
                <motion.div key={t} className="flex items-center gap-3 rounded-[16px] bg-white/65 px-4 py-2.5 text-left text-[16px] font-semibold text-ink shadow-[0_6px_20px_rgba(35,38,58,0.06)] backdrop-blur"
                  initial={{ x: i % 2 ? 120 : -120, opacity: 0 }} animate={i < shown ? { x: 0, opacity: 1 } : { x: i % 2 ? 120 : -120, opacity: 0 }} transition={spring}>
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-ink/10 text-[12px]">{i + 1}</span>{t}
                </motion.div>
              ))}
            </div>
            <Slam on={b >= 2.75} className={`${H2} mt-4 text-[#c85660]`}>Every. Sip.</Slam>
          </motion.div>
        ) : (
          <motion.div key="bottle" className="flex flex-col items-center" initial={{ x: 300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={spring}>
            <Slam on from="up" className={`${H3} text-ink-2`}>Smart bottles?</Slam>
            {/* bulky bottle with a draining battery */}
            <div className="relative mt-4 h-[26vh] w-[17vh] rounded-[3vh] border-[1.2vh] border-ink/70 bg-white/40">
              <div className="absolute -top-[3.2vh] left-1/2 h-[3vh] w-[8vh] -translate-x-1/2 rounded-t-[1vh] bg-ink/70" />
              <div className="absolute inset-x-[2vh] bottom-[2vh] top-[40%] rounded-[1.4vh] border-[0.6vh] border-ink/60 p-[0.6vh]">
                <motion.div className="absolute inset-x-[0.6vh] bottom-[0.6vh] rounded-[0.8vh]" animate={{ height: `calc(${charge * 100}% - 1.2vh)`, backgroundColor: charge > 0.35 ? "#22c55e" : "#ef4444" }} transition={{ duration: 0.2 }} />
              </div>
              {charge <= 0 && <motion.span className={`${hype} absolute inset-0 grid place-items-center text-[6vh] text-[#ef4444]`} initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>!</motion.span>}
            </div>
            <div className="mt-4 flex gap-2">
              {["Heavy.", "Bulky.", "Needs charging."].map((t, k) => (
                <Slam key={t} on={b >= 4.75 + k * 0.75} from={k % 2 ? "right" : "left"} className={`${hype} text-[clamp(24px,7vw,44px)] ${k === 2 ? "text-[#c85660]" : "text-ink"}`}>{t}</Slam>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Center>
  );
}

function Break({ b }: ShotProps) {
  const one = b >= 2, tap = b >= 3;
  const black = b >= 3.5;
  return (
    <Center>
      <motion.div animate={black ? { opacity: 0 } : { opacity: 1 }} transition={{ duration: 0.05 }}>
        <Slam on={b >= 0} from="up" className={`${H3} text-ink-2`}>What if it took</Slam>
        <Slam on={one} className={`${H1} text-ink`}>one</Slam>
        <motion.div initial={false} animate={tap ? { scale: [2.6, 1.1], opacity: 1 } : { scale: 3, opacity: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.9, 0.3, 1] }}
          className={`${hype} text-[clamp(120px,44vw,280px)] text-hydro`}>tap?</motion.div>
      </motion.div>
    </Center>
  );
}

/* ---------------------------------------------------------------- Act 2: the drop */

const BOTTLE = 25, GOAL = 100;
/** Seconds into /intro/tap-real.mp4 where the phone touches the tag; that frame lands on the drop. */
const CONTACT_S = 1.3;
const TAP_BEAT = DROP;

// Real footage: a phone tapping the tag on a bottle in a kitchen. The video is slaved to the audio
// clock so contact lands exactly on the drop; the lock-screen notification is overlaid on the hit.
function Tap({ b }: ShotProps) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    const sync = () => {
      const target = CONTACT_S + (clockFn() - TAP_BEAT * BEAT);
      if (target >= 0 && target < v.duration - 0.05) {
        if (Math.abs(v.currentTime - target) > 0.08) v.currentTime = target;
        if (v.paused) void v.play().catch(() => {});
      }
      raf = requestAnimationFrame(sync);
    };
    v.currentTime = Math.max(0, CONTACT_S + (clockFn() - TAP_BEAT * BEAT));
    raf = requestAnimationFrame(sync);
    return () => { cancelAnimationFrame(raf); v.pause(); };
  }, []);
  const rel = b - (TAP_BEAT - SHOTS_TAP_START); // beats since the drop
  const hit = rel >= 0;
  return (
    <div className="relative h-full overflow-hidden">
      <video ref={video} src="/intro/tap-real.mp4" poster="/intro/tap-start.jpg" muted playsInline preload="auto"
        className="absolute inset-0 h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

      {/* iOS lock-screen style banner, exactly what you see when the tag is read */}
      <motion.div className="absolute inset-x-[4%] top-[3.5%] z-20 rounded-[22px] bg-[rgba(245,245,247,0.72)] p-3.5 text-black shadow-[0_10px_40px_rgba(0,0,0,0.35)] backdrop-blur-2xl"
        initial={{ y: "-140%", opacity: 0 }} animate={hit ? { y: 0, opacity: 1 } : { y: "-140%", opacity: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 32, delay: hit ? 0.08 : 0 }}>
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
          <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-[10px]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between"><span className="text-[14px] font-semibold">Fathom</span><span className="text-[12px] text-black/50">now</span></div>
            <p className="text-[14px] font-semibold leading-snug">Tag read · +{BOTTLE} oz</p>
            <p className="text-[13px] leading-snug text-black/70">{BOTTLE} of {GOAL} oz today. Nice start.</p>
          </div>
        </div>
      </motion.div>

      <div className="pointer-events-none absolute inset-x-0 bottom-[7%] z-30 px-6 text-center">
        <AnimatePresence mode="popLayout">
          {!hit ? null : rel < 2 ? (
            <motion.p key="tap" className={`${H1} text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ x: -300, opacity: 0, transition: { duration: 0.18 } }} transition={spring}>Tap.</motion.p>
          ) : rel < 3.5 ? (
            <motion.p key="done" className={`${H1} text-emerald-300 drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ x: 300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ y: -200, opacity: 0, transition: { duration: 0.18 } }} transition={spring}>Logged.</motion.p>
          ) : (
            <motion.p key="no" className={`${H2} text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ y: 200, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring}>No typing.<br /><span className="text-cyan-300">No excuses.</span></motion.p>
          )}
        </AnimatePresence>
      </div>
      {hit && rel < 1 && <motion.div className="pointer-events-none absolute inset-0 z-40 bg-white" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.5, 0] }} transition={{ duration: 0.3, times: [0, 0.15, 1] }} />}
    </div>
  );
}

const STEPS: { n: string; title: string; body: string }[] = [
  { n: "1", title: "Stick a tag", body: "A thin Fathom tag goes on the bottle you already own." },
  { n: "2", title: "Tap your phone", body: "No battery, no charging. Your phone powers the tag." },
  { n: "3", title: "Logged", body: "The right amount lands in your day instantly." },
];
function Setup({ b }: ShotProps) {
  const shown = Math.min(3, Math.floor(b / 2) + 1);
  return (
    <div className="flex h-full flex-col justify-center px-6">
      <Slam on={b >= 0} from="up" className={`${H3} text-hydro`}>Zero charging. Ever.</Slam>
      <div className="mt-6 space-y-4">
        {STEPS.map((st, i) => (
          <Slam key={st.n} on={i < shown} from={i % 2 ? "right" : "left"} className="flex items-center gap-4 rounded-[24px] bg-white/60 p-4 shadow-[0_8px_30px_rgba(35,38,58,0.08)] backdrop-blur">
            <span className={`${hype} grid h-16 w-16 shrink-0 place-items-center rounded-[18px] bg-white text-[44px] text-[#0891b2]`}>{st.n}</span>
            <span className="min-w-0">
              <span className={`${hype} block text-[clamp(28px,8vw,44px)] text-ink`}>{st.title}</span>
              <span className="block text-[15px] font-medium leading-snug text-ink-2">{st.body}</span>
            </span>
          </Slam>
        ))}
      </div>
    </div>
  );
}

function ScreenShot({ title, accent, how, children, b }: { title: [string, string]; accent: string; how?: string; children: ReactNode; b: number }) {
  return (
    <div className="relative flex h-full flex-col px-5">
      <div className="pt-[2vh] text-center">
        <Slam on={b >= 0} from="up" className={`${H3} text-ink`}>{title[0]}</Slam>
        <Slam on={b >= 0.5} className={`${H2} ${accent}`}>{title[1]}</Slam>
      </div>
      <motion.div className="relative min-h-0 flex-1 pb-2 pt-2" initial={{ y: 80, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={spring}>{children}</motion.div>
      {how && (
        <motion.p className="mx-auto mb-[3vh] max-w-sm rounded-2xl bg-white/65 px-4 py-2.5 text-center text-[15px] font-medium leading-snug text-ink-2 backdrop-blur"
          initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: b >= 1 ? 1 : 0 }} transition={{ ...spring, delay: 0.05 }}>{how}</motion.p>
      )}
    </div>
  );
}
/** The interactive beat: the viewer fills the ring themselves. Each tap logs a bottle (with haptics);
 *  if they just watch, it fills on its own by the end of the shot. The music never stops. */
function Progress({ b }: ShotProps) {
  const [taps, setTaps] = useState(0);
  const tapOz = 40 + taps * 15;
  const autoOz = b >= 5 ? [55, 70, 85, 100][Math.min(3, Math.floor((b - 5) * 2))] : 40;
  const oz = Math.min(GOAL, Math.max(tapOz, autoOz));
  const full = oz >= GOAL;
  const tap = () => {
    if (full) return;
    setTaps((t) => t + 1);
    haptic(tapOz + 15 >= GOAL ? [30, 30, 60] : 18);
    blip(tapOz + 15 >= GOAL ? [1046, 1318, 1568] : [1100]);
  };
  return (
    <div className="h-full cursor-pointer touch-manipulation" onPointerDown={tap}>
      <ScreenShot b={b} title={["Close", "the ring."]} accent="text-hydro"
        how={full ? (taps ? "That's it. Every tap fills your ring." : "Every tap fills your daily ring.") : undefined}>
        <PhoneScreen><TodayScreen oz={oz} goal={GOAL} streak={full ? 5 : 4} avg={94} expectedFrac={0.7} /></PhoneScreen>
        {full && <Burst key="ring" count={70} spread={280} seed={42} />}
        <AnimatePresence>
          {!full && b >= 0.5 && (
            <motion.div key="prompt" className="pointer-events-none absolute inset-x-0 bottom-[6%] flex justify-center"
              initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ scale: 1.2, opacity: 0, transition: { duration: 0.2 } }} transition={spring}>
              <motion.span className="flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-[16px] font-bold text-white shadow-[0_12px_40px_rgba(35,38,58,0.3)]"
                animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 0.51, repeat: Infinity }}>
                <span aria-hidden className="relative grid h-4 w-4 place-items-center"><span className="absolute h-4 w-4 animate-ping rounded-full bg-white/60" /><span className="h-2.5 w-2.5 rounded-full bg-white" /></span> Tap to drink · {Math.round(oz)} / {GOAL} oz
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </ScreenShot>
    </div>
  );
}
function Coach({ b }: ShotProps) {
  const lines = [
    { role: "user" as const, content: "When do I usually fall behind?" },
    { role: "assistant" as const, content: "Afternoons. You average 18 oz between noon and 4 PM, half your morning pace. A bottle at 1 PM keeps you on track." },
  ];
  const shown = b >= 2.5 ? 2 : b >= 0.5 ? 1 : 0;
  return (
    <ScreenShot b={b} title={["A coach that", "knows you."]} accent="text-[#7c6cc4]" how="Ask anything. It learns your patterns and tells you when you usually slip.">
      <PhoneScreen activeTab="Profile"><CoachScreen lines={lines.slice(0, shown)} thinking={b >= 1 && b < 2.5} /></PhoneScreen>
    </ScreenShot>
  );
}
function Crew({ b }: ShotProps) {
  const climbed = b >= 3;
  const rows: BoardRow[] = [
    { id: "s", name: "Sam Carter", username: "samc", oz: 96, pct: 96 },
    { id: "p", name: "Priya Shah", username: "priya", oz: 88, pct: 88 },
    { id: "m", name: "Marcus Lee", username: "marcus", oz: 74, pct: 74 },
    { id: "y", name: "Alex Rivera", username: "alex", oz: climbed ? 104 : 62, pct: climbed ? 104 : 62, me: true },
  ].sort((a, b) => b.pct - a.pct);
  return (
    <ScreenShot b={b} title={["Then beat", "your friends."]} accent="text-warn" how="Find friends by name, race them daily and nudge anyone who falls behind.">
      <PhoneScreen activeTab="Crew"><CrewScreen rows={rows} /></PhoneScreen>
      {climbed && <Burst key="top" count={50} spread={240} seed={9} colors={["#fcd34d", "#ffffff", "#67e8f9"]} />}
    </ScreenShot>
  );
}

/** Real use case: after a gym set. Footage plus the notification you'd get from the tap. */
const GYM_START = 78;
function GymTap({ b }: ShotProps) {
  const pinged = b >= 2.5;
  return (
    <FootageShot src="/intro/ai-gym-tap.mp4" start={GYM_START} overlay={<>
      <motion.div className="absolute inset-x-[4%] top-[calc(max(env(safe-area-inset-top),12px)+60px)] z-20 rounded-[22px] bg-[rgba(245,245,247,0.78)] p-3.5 text-left text-black shadow-[0_10px_40px_rgba(0,0,0,0.35)] backdrop-blur-2xl"
        initial={{ y: "-160%", opacity: 0 }} animate={pinged ? { y: 0, opacity: 1 } : { y: "-160%", opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}>
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
          <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-[10px]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between"><span className="text-[14px] font-semibold">Fathom</span><span className="text-[12px] text-black/50">now</span></div>
            <p className="text-[14px] font-semibold leading-snug">Tag read · +24 oz</p>
            <p className="text-[13px] leading-snug text-black/70">Workout synced. Goal raised 18 oz for today.</p>
          </div>
        </div>
      </motion.div>
    </>}>
      <Slam on={b >= 0} from="left" className={`${H3} text-cyan-200`}>After the gym.</Slam>
      <Slam on={b >= 1} from="right" className={`${H2} drop-shadow-[0_6px_30px_rgba(0,0,0,0.5)]`}>Drink. Tap. Go.</Slam>
    </FootageShot>
  );
}

function Trends({ b }: ShotProps) {
  return (
    <ScreenShot b={b} title={["See your", "patterns."]} accent="text-hydro" how="Streaks, weekly totals and the days you usually slip, all from your taps.">
      <PhoneScreen activeTab="Trends"><TrendsScreen step={b >= 3.5 ? 2 : b >= 2 ? 1 : 0} /></PhoneScreen>
    </ScreenShot>
  );
}

function SmartGoal({ b }: ShotProps) {
  return (
    <ScreenShot b={b} title={["Your goal", "adapts."]} accent="text-good" how="Workouts and sleep sync from WHOOP or Apple Health, so your goal and timing fit your real day.">
      <PhoneScreen><GoalScreen step={b >= 4 ? 2 : b >= 2 ? 1 : 0} /></PhoneScreen>
    </ScreenShot>
  );
}
const BENEFITS: { big: string; label: string; href: string; cite: string; from: Dir }[] = [
  { big: "−60%", label: "kidney stone risk", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4831051/", cite: "J Nephrol meta-analysis", from: "down" },
  { big: "−47%", label: "bladder infections", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6584323/", cite: "JAMA Intern Med RCT", from: "up" },
  { big: "+44%", label: "more weight lost", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11589796/", cite: "JAMA Netw Open review", from: "down" },
];
const ALIVE = ["Feel", "alive", "again."];
function Benefits({ b }: ShotProps) {
  const i = Math.floor(b / 2);
  if (b >= 6) {
    const w = Math.min(Math.floor(b - 6), 2);
    return (
      <Center>
        {ALIVE.map((word, k) => (
          <Slam key={word} on={w >= k && b < 9.5} from={k === 1 ? "zoom" : k ? "right" : "left"} className={`${H1} ${k === 1 ? "text-hydro" : "text-ink"}`}>{word}</Slam>
        ))}
      </Center>
    );
  }
  const s = BENEFITS[Math.min(i, 2)];
  return (
    <Center>
      <AnimatePresence mode="popLayout">
        <motion.div key={s.big} initial={slamIn[s.from]} animate={{ x: 0, y: 0, opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ y: s.from === "down" ? "-60%" : "60%", opacity: 0, transition: { duration: 0.18 } }} transition={spring}>
          <p className={`${hype} text-[clamp(96px,31vw,200px)] text-ink`}><Echo text={s.big} /></p>
          <p className={`${H3} text-hydro`}>{s.label}</p>
        </motion.div>
      </AnimatePresence>
      <p className="absolute top-[8vh] text-sm font-bold uppercase tracking-[0.3em] text-ink-2">Drink enough and</p>
      <Cite href={s.href}>{s.cite}</Cite>
    </Center>
  );
}

/* ---------------------------------------------------------------- Finale */

export function Finale({ onFinish, onReplay }: { onFinish: () => void; onReplay: () => void }) {
  return (
    <Center>
      <Burst key="finale" count={110} spread={380} seed={77} />
      <motion.div initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 12 }}
        className="flex h-24 w-24 items-center justify-center rounded-[30px] border border-white/70 bg-white/80 shadow-[0_20px_60px_rgba(58,127,179,0.3)] backdrop-blur">
        <FathomMark size={68} color="var(--hydro)" />
      </motion.div>
      <motion.h1 initial={{ scale: 2.2, opacity: 0, filter: "blur(16px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ ...spring, delay: 0.1 }}
        className={`${hype} mt-6 text-[clamp(84px,30vw,200px)] normal-case text-ink`}>fathom</motion.h1>
      <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }} className={`${H3} mt-2 text-hydro`}>Sip. Tap. Track.</motion.p>
      <motion.div className="mt-10 w-full max-w-sm" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, type: "spring" }}>
        <Link href="/get-started" onClick={onFinish}
          className="group relative block overflow-hidden rounded-2xl bg-ink py-5 text-xl font-extrabold text-white shadow-[0_20px_60px_rgba(35,38,58,0.25)] transition active:scale-[0.97]">
          <motion.span className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/60 to-transparent"
            animate={{ x: ["-120%", "420%"] }} transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut" }} />
          <span className="relative">Create my account</span>
        </Link>
        <p className="mt-4 text-[15px] text-ink-2">
          <Link href="/login" onClick={onFinish} className="font-semibold text-hydro">I already have an account</Link>
          <span className="mx-2 text-ink-2">·</span>
          <button type="button" onClick={onReplay} className="font-semibold text-ink-2 hover:text-ink">Watch again</button>
        </p>
      </motion.div>
    </Center>
  );
}

/** The whole cut. `start` is in beats (~0.51 s each); see lib/hype-music.ts for the matching track.
 *  Problem (0–24) → what it does (24–37) → why it's hard (37–56.5) → the tap (57) → Fathom (62–123). */
const SHOTS_TAP_START = DROP - 0.5;
export const SHOTS: Shot[] = [
  { id: "slump", start: SLUMP_START, from: "zoom", bg: "#000000", Component: Slump },
  { id: "headlines", start: 16, from: "up", bg: "#ece8f4", Component: Headlines },
  { id: "effects", start: 24, from: "right", bg: "#f6e1e4", Component: Effects },
  { id: "howmuch", start: 37, from: "left", bg: "#e5e1f4", Component: HowMuch },
  { id: "tedious", start: 45, from: "down", bg: "#f4dde6", Component: Tedious },
  { id: "break", start: 53, from: "zoom", bg: "#dde9f3", Component: Break },
  { id: "tap", start: SHOTS_TAP_START, from: "zoom", bg: "#000000", Component: Tap },
  { id: "setup", start: 62, from: "right", bg: "#d9ebf3", Component: Setup },
  { id: "progress", start: 70, from: "up", bg: "#dcefea", Component: Progress },
  { id: "gym", start: GYM_START, from: "zoom", bg: "#000000", Component: GymTap },
  { id: "goal", start: 84, from: "right", bg: "#dff0e4", Component: SmartGoal },
  { id: "trends", start: 92, from: "left", bg: "#dbeaf5", Component: Trends },
  { id: "coach", start: 98, from: "right", bg: "#e8e2f6", Component: Coach },
  { id: "crew", start: 107, from: "left", bg: "#fbecd6", Component: Crew },
  { id: "benefits", start: 113, from: "down", bg: "#dbefe5", Component: Benefits },
];
export const FINALE_BEAT = LOGO_BEAT;
