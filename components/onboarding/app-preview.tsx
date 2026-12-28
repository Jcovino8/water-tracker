"use client";

// Real app UI, rendered inside a phone for the intro story. These use the exact same components,
// sizes and copy as the app (Today, NFC tap, Crew, Coach), drawn at true iPhone size (390×844)
// and scaled to fit, so what people see here is what they get after sign-up.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, Button, Card, Dial, Icon, Label, PageHeader, SectionHeader, Segmented, type IconName } from "@/components/ui";
import { Moji, type MojiName } from "@/components/tallymoji";

const W = 390, H = 844;

/** A phone frame whose screen is the real app at 390×844, scaled to the available space. */
export function PhoneScreen({ children, tabs = true, activeTab = "Today", className = "" }:
  { children: ReactNode; tabs?: boolean; activeTab?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      // offset* ignores CSS transforms, so a parent mid-zoom/slide doesn't skew the fit.
      setScale(Math.min((el.offsetWidth - 12) / W, (el.offsetHeight - 12) / H));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={`relative flex h-full w-full items-center justify-center ${className}`}>
      <div className="relative shrink-0 rounded-[52px] border-[6px] border-[#2a2f36] bg-black shadow-[0_30px_90px_rgba(0,0,0,0.7)]"
        style={{ width: W * scale + 12, height: H * scale + 12 }}>
        <div className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-[46px] bg-black text-ink" style={{ width: W, height: H, transform: `scale(${scale})` }}>
          {/* status bar + island */}
          <div className="flex h-[54px] items-center justify-between px-8 pt-2 text-[16px] font-semibold">
            <span>9:41</span>
            <span className="absolute left-1/2 top-[11px] h-[34px] w-[120px] -translate-x-1/2 rounded-full bg-black ring-1 ring-white/5" />
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-[3px] border border-white/80"><span className="block h-full w-3/4 bg-white/90" /></span></span>
          </div>
          <div className="absolute inset-x-0 bottom-0 top-[54px] overflow-hidden px-5">{children}</div>
          {tabs && <TabBar active={activeTab} />}
        </div>
      </div>
    </div>
  );
}

const TABS: { label: string; icon: IconName }[] = [
  { label: "Today", icon: "home" }, { label: "Trends", icon: "trends" }, { label: "Log", icon: "plus" }, { label: "Crew", icon: "crew" }, { label: "Profile", icon: "user" },
];
function TabBar({ active }: { active: string }) {
  return (
    <nav className="absolute inset-x-0 bottom-0 border-t border-line bg-black/85 backdrop-blur-xl">
      <ul className="flex items-end justify-around px-2 pb-6 pt-2">
        {TABS.map((t) => {
          const on = t.label === active, center = t.label === "Log";
          return (
            <li key={t.label} className="flex flex-1 flex-col items-center gap-1 py-1">
              {center ? (
                <span className="-mt-5 grid h-14 w-14 place-items-center rounded-full bg-hydro text-black shadow-[0_8px_30px_rgba(47,211,240,0.35)]"><Icon name="plus" size={26} stroke={2.6} /></span>
              ) : <Icon name={t.icon} size={22} className={on ? "text-ink" : "text-ink-3"} />}
              <span className={`caps text-[10px] ${on ? "text-ink" : "text-ink-3"}`}>{t.label}</span>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* ---------------------------------------------------------------- Today (exact copy of app/(app)/page.tsx top) */

export function TodayScreen({ oz, goal = 100, bottle = 25, streak = 4, avg = 92, expectedFrac = 0.55, showWeek = false, week }:
  { oz: number; goal?: number; bottle?: number; streak?: number; avg?: number; expectedFrac?: number; showWeek?: boolean; week?: { d: string; oz: number }[] }) {
  const progress = Math.min(1, oz / goal);
  const expected = expectedFrac * goal;
  const delta = oz - expected;
  const tone = delta >= 0 ? "var(--good)" : "var(--warn)";
  const paceMoji: MojiName = oz >= goal ? "party" : delta >= 0 ? "rocket" : "hourglass";
  return (
    <div>
      <header className="flex items-center justify-between pb-2 pt-2">
        <Avatar name="Alex Rivera" size={38} />
        <div className="text-center">
          <p className="num text-[17px] font-bold uppercase tracking-wider">Today</p>
          <p className="text-[12px] text-ink-3">Monday, Dec 28</p>
        </div>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="tag" size={18} /></span>
      </header>
      <section className="mt-4 flex flex-col items-center">
        <Dial value={progress} size={264} stroke={16} marker={expectedFrac}>
          <Label className="mb-1">Hydration</Label>
          <motion.p key={oz} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="num text-[76px] font-bold leading-[0.9]">{Math.round(oz)}</motion.p>
          <p className="num mt-1 text-[17px] font-semibold uppercase tracking-wider text-ink-2">of {goal} oz</p>
          <p className="num mt-2 text-[15px] font-semibold text-hydro">{Math.round(progress * 100)}%</p>
        </Dial>
        <p className="mt-3 flex items-center gap-2 text-[12px] text-ink-3"><span className="inline-block h-2.5 w-0.5 rounded bg-white" /> where you should be by now</p>
      </section>
      <section className="mt-6 grid grid-cols-3 gap-3">
        <Card className="flex flex-col items-center px-2 py-4">
          <Dial value={Math.min(1, oz / Math.max(1, expected))} size={64} stroke={6} color={tone}><Moji name={paceMoji} size={28} /></Dial>
          <p className="num mt-2 text-[22px] font-bold leading-none" style={{ color: tone }}>{delta >= 0 ? "+" : "−"}{Math.round(Math.abs(delta))}</p>
          <Label className="mt-1 text-center">{oz >= goal ? "Goal hit" : delta >= 0 ? "Ahead" : "Behind"}</Label>
        </Card>
        <Card className="flex flex-col items-center px-2 py-4">
          <Dial value={Math.min(1, streak / 7)} size={64} stroke={6} color="var(--warn)"><Moji name="flame" size={28} /></Dial>
          <p className="num mt-2 text-[22px] font-bold leading-none">{streak}</p>
          <Label className="mt-1">Day streak</Label>
        </Card>
        <Card className="flex flex-col items-center px-2 py-4">
          <Dial value={avg / goal} size={64} stroke={6} color="var(--hydro)"><Moji name="wave" size={28} /></Dial>
          <p className="num mt-2 text-[22px] font-bold leading-none">{avg}</p>
          <Label className="mt-1">7-day avg</Label>
        </Card>
      </section>
      {showWeek && week ? <WeekCard week={week} goal={goal} /> : (
        <section className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-3">
          <Button variant="hydro" size="lg"><Icon name="bottle" size={18} /> +{bottle} oz</Button>
          <Button variant="secondary" size="lg">+8 oz</Button>
          <span className="grid h-14 w-14 place-items-center rounded-full bg-surface-3"><Icon name="edit" size={18} /></span>
        </section>
      )}
    </div>
  );
}

export function WeekCard({ week, goal }: { week: { d: string; oz: number }[]; goal: number }) {
  return (
    <>
      <SectionHeader title="This week" action={<span className="caps text-[11px] text-hydro">Trends</span>} />
      <div className="block rounded-[20px] border border-line bg-surface px-4 pb-4 pt-5">
        <div className="flex h-28 items-end gap-2">
          {week.map((d, i) => {
            const isToday = i === week.length - 1;
            const h = Math.max(4, Math.min(1, d.oz / goal) * 100);
            return (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="relative w-full flex-1">
                  <motion.div className="absolute inset-x-0 bottom-0 rounded-md" initial={{ height: "4%" }} animate={{ height: `${h}%` }}
                    transition={{ delay: 0.5 + i * 0.12, type: "spring", stiffness: 120, damping: 16 }}
                    style={{ background: d.oz >= goal ? "var(--good)" : isToday ? "var(--hydro)" : "rgba(47,211,240,0.35)" }} />
                </div>
                <span className={`caps text-[10px] ${isToday ? "text-ink" : "text-ink-3"}`}>{d.d}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- NFC tap result (exact copy of app/nfc/[token]) */

export function NfcLoggedScreen({ amount, oz, goal }: { amount: number; oz: number; goal: number }) {
  return (
    <div className="relative flex h-full items-center justify-center">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(34,224,122,0.18),transparent_65%)]" />
      <motion.div className="relative w-full text-center" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
        <div className="flex justify-center">
          <Dial value={oz / goal} size={220} stroke={14} color="var(--good)">
            <p className="num text-[64px] font-bold leading-none">+{amount}</p>
            <p className="caps mt-1 text-[13px] text-ink-2">oz logged</p>
          </Dial>
        </div>
        <span className="mt-6 flex items-center justify-center gap-2 text-[17px] font-semibold"><Moji name={oz >= goal ? "party" : "tap"} size={24} />My bottle</span>
        <p className="mt-1 text-[15px] text-ink-2">{oz >= goal ? `Goal hit · ${oz} oz today` : `${oz} of ${goal} oz today`}</p>
      </motion.div>
    </div>
  );
}

/* ---------------------------------------------------------------- Crew leaderboard (exact copy of social/page.tsx rows) */

export type BoardRow = { id: string; name: string; username: string; oz: number; pct: number; me?: boolean };
export function CrewScreen({ rows }: { rows: BoardRow[] }) {
  return (
    <div>
      <PageHeader title="Crew" subtitle="Friends & groups" right={<span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="plus" size={18} /></span>} />
      <Segmented className="mt-3" value="board" onChange={() => {}} options={[{ value: "board", label: "Board" }, { value: "friends", label: "Friends" }, { value: "groups", label: "Groups" }, { value: "challenges", label: "Challenges" }]} />
      <Segmented className="mt-3" value="1" onChange={() => {}} options={[{ value: "1", label: "Today" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }]} />
      <ol className="mt-5 space-y-2">
        {rows.map((p, i) => (
          <motion.li layout key={p.id} transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className={`flex items-center gap-3 rounded-[20px] border px-4 py-3 ${p.me ? "border-hydro/40 bg-hydro/[0.06]" : "border-line bg-surface"}`}>
            {i === 0 ? <Moji name="crown" size={26} title="Leader" /> : <span className="num w-[26px] text-center text-[20px] font-bold text-ink-3">{i + 1}</span>}
            <Avatar name={p.name} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{p.name}{p.me && <span className="ml-1.5 text-ink-3">(you)</span>}</span>
              <span className="block truncate text-[13px] text-ink-3">{p.oz} oz · @{p.username}</span>
            </span>
            <Dial value={p.pct / 100} size={46} stroke={5} color={p.pct >= 100 ? "var(--good)" : "var(--hydro)"}>
              <span className="num text-[13px] font-bold">{p.pct}%</span>
            </Dial>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- Coach chat (exact copy of coach/page.tsx bubbles) */

export type ChatLine = { role: "user" | "assistant"; content: string };
export function CoachScreen({ lines, thinking }: { lines: ChatLine[]; thinking: boolean }) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Coach" subtitle="Ask anything"
        right={<span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="clock" size={18} /></span>} />
      <div className="flex-1 space-y-3 pt-3">
        <AnimatePresence initial={false}>
          {lines.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={`flex items-end gap-2 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && <Moji name="drop" size={24} className="mb-1" />}
              <p className={`max-w-[82%] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed ${m.role === "user" ? "rounded-br-md bg-hydro text-black" : "rounded-bl-md bg-surface-2"}`}>{m.content}</p>
            </motion.div>
          ))}
        </AnimatePresence>
        {thinking && (
          <div className="flex items-end gap-2">
            <Moji name="drop" size={24} className="mb-1" />
            <span className="flex gap-1 rounded-[20px] rounded-bl-md bg-surface-2 px-4 py-3.5">
              {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${i * 120}ms` }} />)}
            </span>
          </div>
        )}
      </div>
      <div className="mb-[112px] flex items-center gap-2 rounded-full border border-line bg-surface-2/95 p-1.5 pl-4">
        <span className="h-10 flex-1 py-2.5 text-[16px] text-ink-3">Ask your coach…</span>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-hydro text-black opacity-30">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Tally push notification (real coach copy) */

export function TallyPush({ title, body, time = "now" }: { title: string; body: string; time?: string }) {
  return (
    <div className="rounded-[22px] bg-white/[0.14] p-3 backdrop-blur-xl">
      <div className="flex items-start gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
        <img src="/icons/icon-192.png" alt="" className="h-9 w-9 rounded-[9px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold text-white">{title}</span><span className="text-[11px] text-white/50">{time}</span></div>
          <p className="text-[13px] leading-snug text-white/85">{body}</p>
        </div>
      </div>
    </div>
  );
}
