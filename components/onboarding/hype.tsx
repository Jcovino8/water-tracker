"use client";

// The intro "hype video": a fixed, beat-timed sequence of shots, styled after Frenzy's cinematic
// opener: huge full-bleed type that slams in on the beat, problem → turn → product, punchy
// "X, not Y" taglines, hard push transitions in every direction, then the logo hit.
// Every shot gets `b`: the current beat relative to the shot's start (half-beat resolution), so all
// motion is locked to the soundtrack in lib/hype-music.ts.

import { AnimatePresence, motion, type TargetAndTransition } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Burst, Liquid, SourceLink } from "./fx";
import { CoachScreen, CrewScreen, PhoneScreen, TodayScreen, type BoardRow } from "./app-preview";

export type Dir = "left" | "right" | "up" | "down" | "zoom";
export type ShotProps = { b: number };
export type Shot = { id: string; start: number; from: Dir; bg: string; Component: (p: ShotProps) => ReactNode };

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
      <span aria-hidden className="absolute inset-0 translate-x-[6px] translate-y-[6px] text-transparent [-webkit-text-stroke:2px_rgba(255,255,255,0.35)]">{text}</span>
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
      <Slam on={b >= 0} from="up" className={`${H3} text-white/70`}>Your body is</Slam>
      <Slam on={b >= 1.5} className={`${hype} text-[clamp(110px,40vw,260px)] text-cyan-300`}><Echo text="60%" /></Slam>
      <Slam on={b >= 3} from="down" className={`${H2} text-white`}>water.</Slam>
      <Cite href="https://www.usgs.gov/special-topics/water-science-school/science/water-you-water-and-human-body">USGS Water Science School</Cite>
    </Center>
  );
}

function Empty({ b }: ShotProps) {
  return (
    <Center>
      <Slam on={b >= 0} from="left" className={`${H3} text-white/70`}>So why are you</Slam>
      <Slam on={b >= 1.5} from="right" className={`${H1} text-white`}>running</Slam>
      <Slam on={b >= 2.5} from="left" className={`${H1} text-white`}>on</Slam>
      <Slam on={b >= 3.5} className={`${H1} text-rose-500`}><motion.span className="inline-block" animate={b >= 3.5 ? { x: [0, -8, 8, -5, 5, 0] } : {}} transition={{ duration: 0.35 }}>empty?</motion.span></Slam>
      <div className="absolute bottom-16 left-1/2 h-3 w-40 -translate-x-1/2 overflow-hidden rounded-full bg-white/10">
        <motion.div className="h-full rounded-full bg-rose-500" initial={{ width: "90%" }} animate={{ width: b >= 3.5 ? "6%" : `${90 - Math.max(0, b) * 20}%` }} transition={{ duration: 0.4 }} />
      </div>
    </Center>
  );
}

function SevenTen({ b }: ShotProps) {
  return (
    <Center>
      <Slam on={b >= 0} className={`${hype} text-[clamp(120px,44vw,280px)] text-white`}>
        <Echo text="7/10" />
      </Slam>
      <Slam on={b >= 1} from="right" className={`${H2} text-amber-300`}>Americans</Slam>
      <Slam on={b >= 2} from="left" className={`${H3} text-white`}>don&apos;t drink enough.</Slam>
      <Cite href="https://europepmc.org/article/MED/42921277">Current Developments in Nutrition, 2026</Cite>
    </Center>
  );
}

const SYMPTOMS: { word: string; color: string; from: Dir }[] = [
  { word: "Tired.", color: "text-white", from: "zoom" },
  { word: "Foggy.", color: "text-rose-400", from: "left" },
  { word: "Headaches.", color: "text-white", from: "right" },
  { word: "Moody.", color: "text-amber-300", from: "up" },
  { word: "Weaker.", color: "text-white", from: "down" },
  { word: "Slower.", color: "text-rose-500", from: "zoom" },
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
            <p className={`${H3} text-white/70`}>Just 2% low</p>
            <p className={`${H1} text-rose-500`}>does all of it.</p>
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
          <motion.div key={n} className="absolute inset-x-0 rounded-[20px] bg-white/[0.13] px-4 py-3 text-left backdrop-blur-xl"
            style={{ top: `${i * 17}%`, zIndex: i }}
            initial={{ y: -300, opacity: 0, rotate: 0 }}
            animate={ignored
              ? { x: i % 2 ? 500 : -500, y: 200, rotate: i % 2 ? 40 : -40, opacity: 0 }
              : b >= i ? { y: 0, opacity: 1, rotate: (i % 2 ? 1 : -1) * (2 + i) } : { y: -300, opacity: 0 }}
            transition={ignored ? { duration: 0.45, delay: i * 0.03, ease: [0.5, 0, 0.9, 0.5] } : spring}>
            <div className="flex items-center gap-2"><span className="h-5 w-5 rounded-md bg-white/30" /><span className="text-[12px] font-semibold text-white/60">WATER APP · now</span></div>
            <p className="mt-1 text-[15px] font-semibold text-white">{n}</p>
          </motion.div>
        ))}
      </div>
      <Slam on={b >= 2 && !ignored} from="down" className={`${H2} absolute bottom-[14vh] text-white`}>Apps nag.</Slam>
      <Slam on={ignored} className={`${H2} absolute bottom-[14vh] text-white`}>You ignore them.</Slam>
    </Center>
  );
}

function Break({ b }: ShotProps) {
  const one = b >= 2, tap = b >= 3;
  const black = b >= 3.5;
  return (
    <Center>
      <motion.div animate={black ? { opacity: 0 } : { opacity: 1 }} transition={{ duration: 0.05 }}>
        <Slam on={b >= 0} from="up" className={`${H3} text-white/70`}>What if it took</Slam>
        <Slam on={one} className={`${H1} text-white`}>one</Slam>
        <motion.div initial={false} animate={tap ? { scale: [2.6, 1.1], opacity: 1 } : { scale: 3, opacity: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.9, 0.3, 1] }}
          className={`${hype} text-[clamp(120px,44vw,280px)] text-cyan-300`}>tap?</motion.div>
      </motion.div>
    </Center>
  );
}

/* ---------------------------------------------------------------- Act 2: the drop */

const BOTTLE = 25, GOAL = 100;
// Life-size: a 25 oz bottle (~26 cm) next to a phone (~15 cm). The phone stays asleep; the tap just
// wakes the lock screen with the tag-read notification. The app itself is shown in the next shots.
function Tap({ b }: ShotProps) {
  const hit = b >= 0;
  return (
    <div className="relative h-full">
      <div className="pointer-events-none absolute inset-x-0 top-[3%] z-30 text-center">
        <AnimatePresence mode="popLayout">
          {b < 2 ? (
            <motion.p key="tap" className={`${H1} text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ x: -300, opacity: 0, transition: { duration: 0.18 } }} transition={spring}>Tap.</motion.p>
          ) : b < 4 ? (
            <motion.p key="done" className={`${H1} text-emerald-300 drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ x: 300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ y: -200, opacity: 0, transition: { duration: 0.18 } }} transition={spring}>Logged.</motion.p>
          ) : (
            <motion.p key="no" className={`${H2} text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]`} initial={{ y: 200, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring}>No typing.<br /><span className="text-cyan-300">No excuses.</span></motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Bottle (sized relative to viewport height so the scale reads as real life) */}
      <div className="absolute bottom-[4%] right-[10%] z-10" style={{ height: "58vh", width: "21vh" }}>
        <div className="mx-auto h-[9%] w-[62%] rounded-t-[1.2vh] rounded-b-sm bg-gradient-to-b from-slate-200 to-slate-400" />
        <div className="mx-auto h-[3%] w-[48%] bg-slate-500" />
        <div className="relative h-[88%] w-full overflow-hidden rounded-b-[4vh] rounded-t-[3vh] border-[3px] border-white/40 bg-white/[0.06] shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
          <Liquid level={0.82} />
          <div className="absolute inset-y-0 left-[12%] w-[10%] bg-gradient-to-b from-white/25 to-transparent" />
          <div className="absolute left-1/2 top-[16%] flex h-[6vh] w-[6vh] -translate-x-1/2 items-center justify-center rounded-full bg-[#0b1118] ring-2 ring-cyan-300/80">
            <svg viewBox="0 0 24 24" className="h-[45%] w-[45%] fill-none stroke-cyan-300" strokeWidth="2.2" strokeLinecap="round"><path d="M8.5 8.5a5 5 0 0 1 0 7" /><path d="M12 6a8.5 8.5 0 0 1 0 12" /><path d="M15.5 3.5a12 12 0 0 1 0 17" /></svg>
          </div>
          <span className="absolute inset-x-0 top-[25%] text-center text-[1.3vh] font-bold uppercase tracking-[0.2em] text-white/70">Tally</span>
          {hit && b < 2 && [0, 0.1, 0.2].map((d) => (
            <motion.span key={d} className="pointer-events-none absolute left-1/2 top-[19.5%] h-[6vh] w-[6vh] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-300"
              initial={{ scale: 0.4, opacity: 1 }} animate={{ scale: 6, opacity: 0 }} transition={{ delay: 0.12 + d, duration: 0.8 }} />
          ))}
        </div>

        {/* Phone (asleep). Its top edge meets the tag exactly on the drop. */}
        <motion.div className="absolute z-20 origin-top-right" style={{ height: "33vh", width: "16vh", right: "46%", top: "14%" }}
          initial={{ x: "-55%", y: "25%", rotate: -14 }}
          animate={hit ? { x: "0%", y: "0%", rotate: 16 } : { x: "-55%", y: "25%", rotate: -14 }}
          transition={hit ? { duration: 0.12, ease: [0.5, 0, 1, 1] } : { duration: 0 }}>
          <div className="relative h-full w-full overflow-hidden rounded-[2.6vh] border-[0.5vh] border-[#2a2f36] bg-[#030405] shadow-[0_25px_60px_rgba(0,0,0,0.7)]">
            <span className="absolute left-1/2 top-[2.2%] h-[3.4%] w-[34%] -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />
            <div className="absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.09)_0%,transparent_35%,transparent_70%,rgba(255,255,255,0.04)_100%)]" />
            {/* Lock screen wakes on the tap */}
            <motion.div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,#0e4a5a,#04131a_70%)]" initial={{ opacity: 0 }} animate={{ opacity: hit ? 1 : 0 }} transition={{ delay: hit ? 0.12 : 0, duration: 0.15 }}>
              <p className="num mt-[22%] text-center text-[4.6vh] font-semibold leading-none text-white/90">9:41</p>
              <p className="mt-[3%] text-center text-[1.2vh] text-white/60">Monday, December 28</p>
            </motion.div>
            <motion.div className="absolute inset-x-[5%] top-[44%] rounded-[1.4vh] bg-white/[0.18] p-[5%] backdrop-blur-xl"
              initial={{ y: -40, opacity: 0, scale: 0.9 }} animate={hit ? { y: 0, opacity: 1, scale: 1 } : { y: -40, opacity: 0, scale: 0.9 }}
              transition={{ ...spring, delay: hit ? 0.16 : 0 }}>
              <div className="flex items-center gap-[6%]">
                {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
                <img src="/icons/icon-192.png" alt="" className="h-[2.6vh] w-[2.6vh] rounded-[0.6vh]" />
                <span className="flex-1 text-[1.15vh] font-semibold text-white">Tally</span>
                <span className="text-[1vh] text-white/50">now</span>
              </div>
              <p className="mt-[4%] text-[1.25vh] font-semibold leading-tight text-white">Tag read · +{BOTTLE} oz</p>
              <p className="text-[1.1vh] leading-tight text-white/70">{BOTTLE} of {GOAL} oz today</p>
            </motion.div>
          </div>
        </motion.div>
      </div>
      {hit && b < 1 && <motion.div className="pointer-events-none absolute inset-0 z-40 bg-white" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.85, 0] }} transition={{ delay: 0.1, duration: 0.45, times: [0, 0.1, 1] }} />}
    </div>
  );
}

const TAGLINES: [string, string][] = [
  ["More water.", "Less thinking."],
  ["Taps,", "not typing."],
  ["Streaks,", "not guilt."],
  ["Friends,", "not excuses."],
];
function Taglines({ b }: ShotProps) {
  const i = Math.min(Math.floor(b / 2), TAGLINES.length - 1);
  const fromLeft = i % 2 === 0;
  return (
    <Center>
      <AnimatePresence mode="popLayout">
        <motion.div key={i} className="w-full"
          initial={{ x: fromLeft ? "-110%" : "110%", skewX: fromLeft ? 14 : -14 }} animate={{ x: 0, skewX: 0 }}
          exit={{ x: fromLeft ? "110%" : "-110%", skewX: fromLeft ? -14 : 14, transition: { duration: 0.22, ease: [0.7, 0, 1, 0.5] } }}
          transition={spring}>
          <p className={`${H1} text-white`}>{TAGLINES[i][0]}</p>
          <motion.p className={`${H1} text-[#04131a]`} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.25 }}>{TAGLINES[i][1]}</motion.p>
        </motion.div>
      </AnimatePresence>
    </Center>
  );
}

function ScreenShot({ title, accent, children, b }: { title: [string, string]; accent: string; children: ReactNode; b: number }) {
  return (
    <div className="relative flex h-full flex-col px-5">
      <div className="pt-[2vh] text-center">
        <Slam on={b >= 0} from="up" className={`${H3} text-white`}>{title[0]}</Slam>
        <Slam on={b >= 0.5} className={`${H2} ${accent}`}>{title[1]}</Slam>
      </div>
      <motion.div className="relative min-h-0 flex-1 pb-3 pt-2" initial={{ y: 80, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={spring}>{children}</motion.div>
    </div>
  );
}
function Progress({ b }: ShotProps) {
  const steps = [40, 55, 70, 85, 100];
  const oz = steps[Math.max(0, Math.min(steps.length - 1, Math.floor(b)))];
  return (
    <ScreenShot b={b} title={["Close", "the ring."]} accent="text-cyan-300">
      <PhoneScreen><TodayScreen oz={oz} goal={GOAL} streak={oz >= GOAL ? 5 : 4} avg={94} expectedFrac={0.7} /></PhoneScreen>
      {oz >= GOAL && <Burst key="ring" count={70} spread={280} seed={42} />}
    </ScreenShot>
  );
}
function Coach({ b }: ShotProps) {
  const lines = [
    { role: "user" as const, content: "When do I usually fall behind?" },
    { role: "assistant" as const, content: "Afternoons. You average 18 oz between noon and 4 PM, half your morning pace. A bottle at 1 PM keeps you on track." },
  ];
  const shown = b >= 3.5 ? 2 : b >= 1 ? 1 : 0;
  return (
    <ScreenShot b={b} title={["A coach that", "knows you."]} accent="text-violet-300">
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
    <ScreenShot b={b} title={["Then beat", "your friends."]} accent="text-amber-300">
      <PhoneScreen activeTab="Crew"><CrewScreen rows={rows} /></PhoneScreen>
      {climbed && <Burst key="top" count={50} spread={240} seed={9} colors={["#fcd34d", "#ffffff", "#67e8f9"]} />}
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
          <Slam key={word} on={w >= k && b < 9.5} from={k === 1 ? "zoom" : k ? "right" : "left"} className={`${H1} ${k === 1 ? "text-[#04131a]" : "text-white"}`}>{word}</Slam>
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
          <p className={`${hype} text-[clamp(96px,31vw,200px)] text-white`}><Echo text={s.big} /></p>
          <p className={`${H3} text-[#04131a]`}>{s.label}</p>
        </motion.div>
      </AnimatePresence>
      <p className="absolute top-[8vh] text-sm font-bold uppercase tracking-[0.3em] text-white/80">Drink enough and</p>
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
        className="flex h-24 w-24 items-center justify-center rounded-[30px] bg-gradient-to-br from-cyan-200 to-cyan-500 shadow-[0_0_90px_rgba(34,211,238,0.7)]">
        <svg viewBox="0 0 24 32" className="h-12 w-10 fill-[#04131a]"><path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" /></svg>
      </motion.div>
      <motion.h1 initial={{ scale: 2.2, opacity: 0, filter: "blur(16px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ ...spring, delay: 0.1 }}
        className={`${hype} mt-6 text-[clamp(110px,40vw,240px)] normal-case text-white`}>tally</motion.h1>
      <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }} className={`${H3} mt-2 text-cyan-300`}>Tap. Track. Thrive.</motion.p>
      <motion.div className="mt-10 w-full max-w-sm" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, type: "spring" }}>
        <Link href="/login?mode=signup" onClick={onFinish}
          className="group relative block overflow-hidden rounded-2xl bg-white py-5 text-xl font-extrabold text-[#04131a] shadow-[0_20px_60px_rgba(34,211,238,0.45)] transition active:scale-[0.97]">
          <motion.span className="absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-200/70 to-transparent"
            animate={{ x: ["-120%", "420%"] }} transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut" }} />
          <span className="relative">Create my account</span>
        </Link>
        <p className="mt-4 text-sm text-white/60">
          <Link href="/login" onClick={onFinish} className="font-semibold text-cyan-300">I already have an account</Link>
          <span className="mx-2 text-white/30">·</span>
          <button type="button" onClick={onReplay} className="font-semibold text-white/70 hover:text-white">Watch again</button>
        </p>
      </motion.div>
    </Center>
  );
}

/** The whole cut. `start` is in beats (0.5 s each); see lib/hype-music.ts for the matching track. */
export const SHOTS: Shot[] = [
  { id: "open", start: 0, from: "zoom", bg: "#05070a", Component: Open },
  { id: "empty", start: 6, from: "up", bg: "#0a0507", Component: Empty },
  { id: "seven", start: 12, from: "right", bg: "#1a0b05", Component: SevenTen },
  { id: "symptoms", start: 17, from: "left", bg: "#14060a", Component: Symptoms },
  { id: "nags", start: 26, from: "down", bg: "#120a1f", Component: Nags },
  { id: "break", start: 36, from: "zoom", bg: "#000000", Component: Break },
  { id: "tap", start: 40, from: "zoom", bg: "#062a33", Component: Tap },
  { id: "tag", start: 48, from: "right", bg: "#0891b2", Component: Taglines },
  { id: "progress", start: 56, from: "up", bg: "#04201c", Component: Progress },
  { id: "coach", start: 64, from: "left", bg: "#150a2a", Component: Coach },
  { id: "crew", start: 70, from: "right", bg: "#221704", Component: Crew },
  { id: "benefits", start: 78, from: "down", bg: "#059669", Component: Benefits },
];
export const FINALE_BEAT = 88;
