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
      {/* Bezel radius tracks the scaled screen radius so the screen's corners sit exactly inside the frame. */}
      <div className="relative shrink-0 overflow-hidden border-[6px] border-[#2a2f36] bg-black shadow-[0_30px_90px_rgba(0,0,0,0.7)] ring-1 ring-white/10"
        style={{ width: W * scale + 12, height: H * scale + 12, borderRadius: 54 * scale + 6 }}>
        <div className="absolute left-0 top-0 origin-top-left overflow-hidden bg-[url(/bg-lake-v2.jpg)] bg-cover bg-top text-ink" style={{ width: W, height: H, transform: `scale(${scale})`, borderRadius: 54 }}>
          {/* status bar + island */}
          <div className="flex h-[54px] items-center justify-between px-8 pt-2 text-[16px] font-semibold">
            <span>9:41</span>
            <span className="absolute left-1/2 top-[11px] h-[34px] w-[120px] -translate-x-1/2 rounded-full bg-black ring-1 ring-white/5" />
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-[3px] border border-ink/70"><span className="block h-full w-3/4 bg-ink/80" /></span></span>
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
    <nav className="absolute inset-x-0 bottom-0 border-t border-line bg-white/65 backdrop-blur-xl">
      <ul className="flex items-end justify-around px-2 pb-6 pt-2">
        {TABS.map((t) => {
          const on = t.label === active, center = t.label === "Log";
          return (
            <li key={t.label} className="flex flex-1 flex-col items-center gap-1 py-1">
              {center ? (
                <span className="-mt-5 grid h-14 w-14 place-items-center rounded-full bg-hydro text-white shadow-[0_8px_30px_rgba(47,211,240,0.35)]"><Icon name="plus" size={26} stroke={2.6} /></span>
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
      <header className="grid grid-cols-[1fr_auto_1fr] items-center pb-2 pt-2">
        <div className="flex items-center gap-2"><Avatar name="Alex Rivera" size={38} /><span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="tag" size={18} /></span></div>
        <div className="text-center">
          <p className="num text-[17px] font-bold uppercase tracking-wider">Today</p>
          <p className="text-[12px] text-ink-3">Monday, Dec 28</p>
        </div>
        <span className="grid h-10 w-10 place-items-center justify-self-end rounded-full bg-surface-2"><Icon name="bell" size={18} /></span>
      </header>
      <section className="mt-4 flex flex-col items-center">
        <Dial value={progress} size={264} stroke={16} marker={expectedFrac}>
          <Label className="mb-1">Hydration</Label>
          <motion.p key={oz} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="num text-[76px] font-bold leading-[0.9]">{Math.round(oz)}</motion.p>
          <p className="num mt-1 text-[17px] font-semibold uppercase tracking-wider text-ink-2">of {goal} oz</p>
          <p className="num mt-2 text-[15px] font-semibold text-hydro">{Math.round(progress * 100)}%</p>
        </Dial>
        <p className="mt-3 flex items-center gap-2 text-[12px] text-ink-3"><span className="inline-block h-2.5 w-0.5 rounded bg-ink" /> where you should be by now</p>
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
      <PageHeader title="Crew" subtitle="Friends, groups & challenges" right={<span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="plus" size={18} /></span>} />
      <Segmented kind="tabs" label="Social sections" className="mt-3" value="friends" onChange={() => {}} options={[{ value: "friends", label: "Friends" }, { value: "groups", label: "Groups" }, { value: "challenges", label: "Challenges" }]} />
      <Segmented label="Leaderboard period" className="mt-3" value="1" onChange={() => {}} options={[{ value: "1", label: "Today" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }]} />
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
              <p className={`max-w-[82%] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed ${m.role === "user" ? "rounded-br-md bg-hydro text-white" : "rounded-bl-md bg-surface-2"}`}>{m.content}</p>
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
        <span className="grid h-10 w-10 place-items-center rounded-full bg-hydro text-white opacity-30">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Fathom push notification (real coach copy) */

export function TallyPush({ title, body, time = "now" }: { title: string; body: string; time?: string }) {
  return (
    <div className="rounded-[22px] bg-white/70 p-3 backdrop-blur-xl">
      <div className="flex items-start gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
        <img src="/icons/icon-192.png" alt="" className="h-9 w-9 rounded-[9px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold text-ink">{title}</span><span className="text-[11px] text-ink-3">{time}</span></div>
          <p className="text-[13px] leading-snug text-ink-2">{body}</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Extra screens for the intro walkthrough */

const DRINK_CHIPS: { label: string; oz: number; color: string }[] = [
  { label: "Water", oz: 16, color: "var(--hydro)" }, { label: "Coffee", oz: 12, color: "#F5A524" }, { label: "Tea", oz: 10, color: "#F5A524" },
  { label: "Sparkling", oz: 12, color: "#A78BFA" }, { label: "Juice", oz: 8, color: "#A78BFA" }, { label: "Electrolytes", oz: 20, color: "#A78BFA" },
];
/** Manual log: pick a drink, see it land in the ring in its own color. */
export function LogScreen({ picked }: { picked: number }) {
  const water = 50, coffee = picked >= 1 ? 12 : 0;
  return (
    <div>
      <PageHeader title="Log a drink" subtitle="Anything you drink counts" />
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {DRINK_CHIPS.map((d, i) => (
          <div key={d.label} className={`rounded-[18px] border px-3 py-3 ${i === 1 && picked >= 1 ? "border-amber-300/60 bg-amber-300/10" : "border-line bg-surface"}`}>
            <span className="block h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
            <span className="mt-2 block text-[14px] font-semibold">{d.label}</span>
            <span className="num block text-[13px] text-ink-3">{d.oz} oz</span>
          </div>
        ))}
      </div>
      <div className="mt-6 flex justify-center">
        <Dial value={(water + coffee) / 100} size={200} stroke={14} segments={[{ value: water / 100, color: "var(--hydro)" }, { value: coffee / 100, color: "#F5A524" }]}>
          <p className="num text-[54px] font-bold leading-none">{water + coffee}</p>
          <p className="num text-[13px] uppercase tracking-wider text-ink-2">of 100 oz</p>
        </Dial>
      </div>
      <div className="mt-4 flex justify-center gap-4 text-[12px] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-hydro" /> Water</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-400" /> Coffee & tea</span>
      </div>
      <div className="mt-5 flex items-center justify-center gap-2">
        <span className="flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 text-[13px] font-semibold text-amber-200"><Moji name="bolt" size={16} /> + Electrolytes</span>
        <span className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold text-ink-2"><Moji name="scoop" size={16} /> + Creatine</span>
      </div>
    </div>
  );
}

/** Smart goal: base + synced adjustments + a plan built around real wake/bed times. */
export function GoalScreen({ step }: { step: number }) {
  const rows = [
    { moji: "bolt" as MojiName, text: "Run · 45 min · from WHOOP", oz: 16 },
    { moji: "sunrise" as MojiName, text: "Hot day · 91°F", oz: 8 },
  ].slice(0, step);
  const total = 100 + rows.reduce((s, r) => s + r.oz, 0);
  return (
    <div>
      <PageHeader title="Today" subtitle="Monday, Dec 28" />
      <SectionHeader title="Goal breakdown" action={<span className="num text-[15px] font-bold">{total} oz</span>} />
      <Card className="p-4">
        <div className="flex items-center justify-between text-[14px]"><span className="text-ink-2">Base goal</span><span className="num font-semibold">100 oz</span></div>
        <AnimatePresence initial={false}>
          {rows.map((r) => (
            <motion.div key={r.text} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="mt-2.5 flex items-center gap-2.5 text-[14px]">
              <Moji name={r.moji} size={20} /><span className="flex-1 text-ink-2">{r.text}</span><span className="num font-semibold text-hydro">+{r.oz}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </Card>
      <SectionHeader title="Today's plan" />
      <Card className="p-4">
        <p className="text-[15px] font-medium">On pace. Next bottle by 11:30 AM.</p>
        <p className="mt-2 text-[12px] text-ink-3"><span className="font-semibold text-good">WHOOP connected</span> · up at 6:42 AM · bed ~10:45 PM</p>
        <ol className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[["31", "9:40 AM"], ["62", "1:10 PM"], ["93", "4:45 PM"], [String(total), "9:45 PM"]].map(([oz, t], i) => (
            <li key={t} className="flex flex-col items-center">
              {i === 0 ? <Moji name="check" size={32} /> : <span className={`grid h-8 w-8 place-items-center rounded-full border-2 ${i === 1 ? "border-hydro text-hydro" : "border-surface-3 text-ink-3"}`}><span className="num text-[13px] font-bold">{i + 1}</span></span>}
              <span className="num mt-1.5 text-[16px] font-bold">{oz}</span><span className="text-[11px] text-ink-3">{t}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

/** A group: chat preview, weekly leaderboard and a fun stat. */
export function GroupScreen({ step }: { step: number }) {
  const rows = [{ n: "Priya Shah", p: 112 }, { n: "Alex Rivera", p: 104, me: true }, { n: "Sam Carter", p: 91 }, { n: "Marcus Lee", p: 77 }];
  return (
    <div>
      <div className="-mx-5 h-[120px] bg-[radial-gradient(ellipse_at_30%_20%,#bcdcef,#e7e1f5_70%)] px-5 pt-14">
        <p className="num text-[26px] font-bold uppercase leading-none">Office League</p>
        <p className="mt-1 text-[12px] text-ink-2">8 members · resets Monday</p>
      </div>
      <Segmented kind="tabs" label="Group sections" className="mt-3" value="board" onChange={() => {}} options={[{ value: "board", label: "Leaderboard" }, { value: "chat", label: "Chat · 3" }, { value: "m", label: "Members" }]} />
      <ol className="mt-3 space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.n} className={`flex items-center gap-3 rounded-[16px] border px-3 py-2 ${r.me ? "border-hydro/40 bg-hydro/[0.06]" : "border-line bg-surface"}`}>
            {i === 0 ? <Moji name="crown" size={22} /> : <span className="num w-[22px] text-center text-[16px] font-bold text-ink-3">{i + 1}</span>}
            <Avatar name={r.n} size={32} /><span className="flex-1 truncate text-[14px] font-semibold">{r.n}</span>
            <span className="num text-[14px] font-bold" style={{ color: r.p >= 100 ? "var(--good)" : "var(--hydro)" }}>{r.p}%</span>
          </li>
        ))}
      </ol>
      <AnimatePresence>
        {step >= 1 && (
          <motion.div key="chat" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex items-end gap-2">
            <Avatar name="Priya Shah" size={28} />
            <p className="rounded-[18px] rounded-bl-md bg-surface-2 px-3.5 py-2 text-[14px]">Who&apos;s catching me this week?</p>
          </motion.div>
        )}
        {step >= 2 && (
          <motion.div key="fact" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex items-center gap-3 rounded-[18px] bg-hydro/10 p-3">
            <Moji name="bottle" size={30} />
            <span className="text-[14px] font-semibold">That&apos;s 2.4 hot tubs of water this month</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Levels, streaks and smart reminders. */
export function LevelScreen({ step }: { step: number }) {
  const pts = step >= 1 ? 412 : 380;
  return (
    <div>
      <PageHeader title="Your level" subtitle="Taps and achievements earn points" />
      <div className="mt-5 flex flex-col items-center">
        <Dial value={step >= 1 ? 0.82 : 0.66} size={180} stroke={12} color="#A78BFA">
          <p className="num text-[13px] uppercase tracking-wider text-ink-3">Level</p>
          <p className="num text-[60px] font-bold leading-none">7</p>
          <p className="text-[14px] font-semibold text-violet-300">River</p>
        </Dial>
        <p className="num mt-2 text-[13px] text-ink-3">{pts} / 500 pts to Lake</p>
      </div>
      <div className="mt-5 grid grid-cols-4 gap-2">
        {(["flame", "trophy", "hundred", "crown"] as MojiName[]).map((m, i) => (
          <div key={m} className={`flex flex-col items-center rounded-[16px] border border-line bg-surface py-3 ${i === 3 && step < 1 ? "opacity-30" : ""}`}>
            <Moji name={m} size={30} /><span className="mt-1 text-[11px] text-ink-3">{["12-day streak", "First 100", "100 oz day", "Weekly #1"][i]}</span>
          </div>
        ))}
      </div>
      <AnimatePresence>
        {step >= 2 && (
          <motion.div key="push" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} className="mt-5">
            <TallyPush title="Your dry spell is starting" body="You usually go quiet from 2 PM. Finish your bottle before it hits." />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------------------------------------- Trends (mirrors app/(app)/trends) */

const TREND_WEEK = [
  { d: "M", oz: 104 }, { d: "T", oz: 92 }, { d: "W", oz: 110 }, { d: "T", oz: 101 }, { d: "F", oz: 76 }, { d: "S", oz: 118 }, { d: "S", oz: 100 },
];
/** step 0: chart grows, 1: stats land, 2: insight card. */
export function TrendsScreen({ step }: { step: number }) {
  const stats: { label: string; value: string; moji: MojiName }[] = [
    { label: "Streak", value: "12 days", moji: "flame" },
    { label: "7-day avg", value: "100 oz", moji: "drop" },
    { label: "Goal hit", value: "6 of 7", moji: "target" },
    { label: "Best day", value: "118 oz", moji: "trophy" },
  ];
  return (
    <div className="px-5 pb-4">
      <PageHeader title="Trends" subtitle="Hydration history" />
      <div className="mt-3"><WeekCard week={TREND_WEEK} goal={100} /></div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={step >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }} transition={{ delay: i * 0.08, type: "spring", stiffness: 300, damping: 24 }}>
            <Card className="flex items-center gap-3 p-4">
              <Moji name={s.moji} size={28} />
              <div><Label>{s.label}</Label><p className="num text-[20px] font-bold leading-tight">{s.value}</p></div>
            </Card>
          </motion.div>
        ))}
      </div>
      <motion.div className="mt-3" initial={{ opacity: 0, y: 16 }} animate={step >= 2 ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }} transition={{ type: "spring", stiffness: 300, damping: 24 }}>
        <Card className="flex items-start gap-3 p-4">
          <Moji name="hourglass" size={28} />
          <p className="text-[14px] leading-snug"><span className="font-semibold">Fridays are your low day.</span> You average 24 oz less than the rest of the week.</p>
        </Card>
      </motion.div>
    </div>
  );
}
