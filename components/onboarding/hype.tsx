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
import { CoachScreen, CrewScreen, GoalScreen, GroupScreen, LevelScreen, LogScreen, PhoneScreen, TodayScreen, type BoardRow } from "./app-preview";
import { BEAT, LOGO_BEAT } from "@/lib/hype-music";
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

/* ---------------------------------------------------------------- Act 1: the problem */

function Open({ b }: ShotProps) {
  return (
    <Center>
      <Slam on={b >= 0} from="up" className={`${H3} text-ink-2`}>Your body is</Slam>
      <Slam on={b >= 1.5} className={`${hype} text-[clamp(110px,40vw,260px)] text-hydro`}><Echo text="60%" /></Slam>
      <Slam on={b >= 3} from="down" className={`${H2} text-ink`}>water.</Slam>
      <Cite href="https://www.usgs.gov/special-topics/water-science-school/science/water-you-water-and-human-body">USGS Water Science School</Cite>
    </Center>
  );
}

function Empty({ b }: ShotProps) {
  return (
    <Center>
      <Slam on={b >= 0} from="left" className={`${H3} text-ink-2`}>So why are you</Slam>
      <Slam on={b >= 1.5} from="right" className={`${H1} text-ink`}>running</Slam>
      <Slam on={b >= 2.5} from="left" className={`${H1} text-ink`}>on</Slam>
      <Slam on={b >= 3.5} className={`${H1} text-[#c85660]`}><motion.span className="inline-block" animate={b >= 3.5 ? { x: [0, -8, 8, -5, 5, 0] } : {}} transition={{ duration: 0.35 }}>empty?</motion.span></Slam>
      <div className="absolute bottom-16 left-1/2 h-3 w-40 -translate-x-1/2 overflow-hidden rounded-full bg-ink/10">
        <motion.div className="h-full rounded-full bg-[#d9727a]" initial={{ width: "90%" }} animate={{ width: b >= 3.5 ? "6%" : `${90 - Math.max(0, b) * 20}%` }} transition={{ duration: 0.4 }} />
      </div>
    </Center>
  );
}

function SevenTen({ b }: ShotProps) {
  return (
    <Center>
      <Slam on={b >= 0} className={`${hype} text-[clamp(120px,44vw,280px)] text-ink`}>
        <Echo text="7/10" />
      </Slam>
      <Slam on={b >= 1} from="right" className={`${H2} text-warn`}>Americans</Slam>
      <Slam on={b >= 2} from="left" className={`${H3} text-ink`}>don&apos;t drink enough.</Slam>
      <Cite href="https://europepmc.org/article/MED/42921277">Current Developments in Nutrition, 2026</Cite>
    </Center>
  );
}

const SYMPTOMS: { word: string; color: string; from: Dir }[] = [
  { word: "Tired.", color: "text-ink", from: "zoom" },
  { word: "Foggy.", color: "text-[#c85660]", from: "left" },
  { word: "Headaches.", color: "text-ink", from: "right" },
  { word: "Moody.", color: "text-warn", from: "up" },
  { word: "Weaker.", color: "text-ink", from: "down" },
  { word: "Slower.", color: "text-[#c85660]", from: "zoom" },
];
function Symptoms({ b }: ShotProps) {
  const i = Math.floor(b);
  const s = SYMPTOMS[Math.min(i, SYMPTOMS.length - 1)];
  return (
    <Center>
      <AnimatePresence mode="popLayout">
        {i < SYMPTOMS.length ? (
          <motion.div key={s.word} className={`${H1} ${s.color}`} initial={slamIn[s.from]} animate={{ scale: 1, x: 0, y: 0, skewX: 0, opacity: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.7, filter: "blur(8px)", transition: { duration: 0.12 } }} transition={spring}>
            {s.word}
          </motion.div>
        ) : (
          <motion.div key="two" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
            <p className={`${H3} text-ink-2`}>Lose just 2% of</p>
            <p className={`${H3} text-ink-2`}>your body&apos;s water</p>
            <p className={`${H2} mt-2 text-[#c85660]`}>and you feel all of it.</p>
          </motion.div>
        )}
      </AnimatePresence>
      <Cite href="https://pubmed.ncbi.nlm.nih.gov/22190027/">Armstrong et al., J Nutr</Cite>
    </Center>
  );
}

const NAGS = ["💧 Drink water!", "Reminder: hydrate", "Did you drink yet?", "Time for water 💦", "You missed a log", "DRINK WATER"];
function Nags({ b }: ShotProps) {
  const ignored = b >= 7;
  return (
    <Center className="justify-start pt-[10vh]">
      <div className="relative h-[52vh] w-full max-w-xs">
        {NAGS.map((n, i) => (
          <motion.div key={n} className="absolute inset-x-0 rounded-[20px] bg-white/60 px-4 py-3 text-left backdrop-blur-xl"
            style={{ top: `${i * 17}%`, zIndex: i }}
            initial={{ y: -300, opacity: 0, rotate: 0 }}
            animate={ignored
              ? { x: i % 2 ? 500 : -500, y: 200, rotate: i % 2 ? 40 : -40, opacity: 0 }
              : b >= i ? { y: 0, opacity: 1, rotate: (i % 2 ? 1 : -1) * (2 + i) } : { y: -300, opacity: 0 }}
            transition={ignored ? { duration: 0.45, delay: i * 0.03, ease: [0.5, 0, 0.9, 0.5] } : spring}>
            <div className="flex items-center gap-2"><span className="h-5 w-5 rounded-md bg-hydro/40" /><span className="text-[12px] font-semibold text-ink-2">WATER APP · now</span></div>
            <p className="mt-1 text-[15px] font-semibold text-ink">{n}</p>
          </motion.div>
        ))}
      </div>
      <Slam on={b >= 2 && !ignored} from="down" className={`${H2} absolute bottom-[14vh] text-ink`}>Apps nag.</Slam>
      <Slam on={ignored} className={`${H2} absolute bottom-[14vh] text-ink`}>You ignore them.</Slam>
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
const TAP_BEAT = 40;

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
  { n: "1", title: "Stick a tag", body: "A Fathom tag goes on your bottle. Set its size once." },
  { n: "2", title: "Tap after a refill", body: "Hold your phone to the tag. No app to open, works locked." },
  { n: "3", title: "Done", body: "The exact amount is logged and your day updates." },
];
function Setup({ b }: ShotProps) {
  const shown = Math.min(3, Math.floor(b / 2) + 1);
  return (
    <div className="flex h-full flex-col justify-center px-6">
      <Slam on={b >= 0} from="up" className={`${H3} text-hydro`}>How it works</Slam>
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
  const shown = b >= 3.5 ? 2 : b >= 1 ? 1 : 0;
  return (
    <ScreenShot b={b} title={["A coach that", "knows you."]} accent="text-[#7c6cc4]" how="Ask anything. It learns your patterns and tells you when you usually slip.">
      <PhoneScreen activeTab="Profile"><CoachScreen lines={lines.slice(0, shown)} thinking={b >= 1.5 && b < 3.5} /></PhoneScreen>
    </ScreenShot>
  );
}
function Crew({ b }: ShotProps) {
  const climbed = b >= 4;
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

function LogAnything({ b }: ShotProps) {
  return (
    <ScreenShot b={b} title={["Coffee?", "It counts."]} accent="text-warn" how="Log any drink in two taps. Add electrolytes or creatine to a bottle anytime.">
      <PhoneScreen activeTab="Log"><LogScreen picked={b >= 2 ? 1 : 0} /></PhoneScreen>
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
function Groups({ b }: ShotProps) {
  return (
    <ScreenShot b={b} title={["Squad", "up."]} accent="text-hydro" how="Groups get a chat, a weekly leaderboard that resets Monday, and fun stats.">
      <PhoneScreen activeTab="Crew"><GroupScreen step={b >= 5 ? 2 : b >= 2.5 ? 1 : 0} /></PhoneScreen>
    </ScreenShot>
  );
}
function Levels({ b }: ShotProps) {
  return (
    <ScreenShot b={b} title={["Level", "up."]} accent="text-[#7c6cc4]" how="Taps earn points and badges. Reminders only show up when you're actually falling behind.">
      <PhoneScreen activeTab="Profile"><LevelScreen step={b >= 4 ? 2 : b >= 2 ? 1 : 0} /></PhoneScreen>
      {b >= 2 && b < 3 && <Burst key="lvl" count={40} spread={220} seed={5} colors={["#c4b5fd", "#ffffff", "#67e8f9"]} />}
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
        <Link href="/login?mode=signup" onClick={onFinish}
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

/** The whole cut. `start` is in beats (0.5 s each); see lib/hype-music.ts for the matching track. */
const SHOTS_TAP_START = 39.5;
export const SHOTS: Shot[] = [
  { id: "open", start: 0, from: "zoom", bg: "#e7e1f5", Component: Open },
  { id: "empty", start: 6, from: "up", bg: "#f6e1e4", Component: Empty },
  { id: "seven", start: 12, from: "right", bg: "#fbe8dc", Component: SevenTen },
  { id: "symptoms", start: 17, from: "left", bg: "#f4dde6", Component: Symptoms },
  { id: "nags", start: 26, from: "down", bg: "#e5e1f4", Component: Nags },
  { id: "break", start: 36, from: "zoom", bg: "#dde9f3", Component: Break },
  { id: "tap", start: SHOTS_TAP_START, from: "zoom", bg: "#000000", Component: Tap },
  { id: "setup", start: 45, from: "right", bg: "#d9ebf3", Component: Setup },
  { id: "progress", start: 53, from: "up", bg: "#dcefea", Component: Progress },
  { id: "log", start: 61, from: "left", bg: "#fbeadb", Component: LogAnything },
  { id: "goal", start: 67, from: "right", bg: "#dff0e4", Component: SmartGoal },
  { id: "coach", start: 75, from: "left", bg: "#e8e2f6", Component: Coach },
  { id: "crew", start: 81, from: "right", bg: "#fbecd6", Component: Crew },
  { id: "groups", start: 87, from: "up", bg: "#dcecf4", Component: Groups },
  { id: "levels", start: 95, from: "left", bg: "#e6e0f5", Component: Levels },
  { id: "benefits", start: 102, from: "down", bg: "#dbefe5", Component: Benefits },
];
export const FINALE_BEAT = LOGO_BEAT;
