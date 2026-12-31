"use client";

import { usePathname, useRouter } from "next/navigation";
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { Moji, MojiName } from "@/components/tallymoji";
import { haptic, Icon, type IconName, useInertApp, useModalFocus } from "@/components/ui";
import { useAgeBand } from "@/components/age-gate";

/** `target` matches every [data-tour~=target] on the page; the spotlight covers them all. */
type Step = { route: string; target: string; moji: MojiName; title: string; body: string };

// The full tour walks the bottom bar left to right, so it never doubles back to a tab.
// Logging comes second so a new user can have their first drink in before the rest (0028, 0192).
const STEPS: Step[] = [
  { route: "/", target: "dial", moji: "target", title: "Your day at a glance", body: "The ring fills as you drink. The marker shows where you should be by now." },
  { route: "/", target: "quick", moji: "bottle", title: "Log in one tap", body: "Tap a button here, or tap your Fathom tag with your phone. To find any other drink by name, use the + below." },
  { route: "/", target: "why", moji: "heart", title: "Why it matters", body: "A research-backed reason to drink. Tap to read more, or swipe for today's pace and your 7-day average." },
  { route: "/", target: "coach", moji: "sparkle", title: "Ask Fathom", body: "Your hydration coach. Ask a question, set a reminder, or just say what you drank." },
  { route: "/", target: "goal", moji: "dumbbell", title: "A goal that adapts", body: "Workouts, heat and short sleep can raise it. Link Apple Health or WHOOP in Profile to sync them." },

  { route: "/trends", target: "trends-chart", moji: "calendar", title: "Your week, day by day", body: "See your daily average, and tap any day for its total. Switch to 1 month or 3 months up top." },
  { route: "/trends", target: "trends", moji: "flame", title: "Streaks and goal days", body: "How often you hit your goal, and how many days in a row. Tap your streak for the last 14 days." },
  { route: "/trends", target: "trends-rhythm", moji: "sunrise", title: "Your rhythm", body: "Fathom learns when you drink: your first sip, your peak hour, and the dry spells in between." },
  { route: "/trends", target: "trends-insights", moji: "trophy", title: "Insights", body: "Your strongest day of the week, the one that needs work, and how close you are to your goal." },

  { route: "/manual-log", target: "log-amount", moji: "bottle", title: "Set any amount", body: "Use plus and minus, drag the slider, or tap a saved size. You can add your own sizes too." },
  { route: "/manual-log", target: "log-drink", moji: "coffee", title: "Every drink counts", body: "Pick coffee, tea, soda and more. Or look up a drink by name to see its sugar and caffeine." },
  { route: "/manual-log", target: "log-when", moji: "hourglass", title: "Forgot to log one?", body: "Add it for earlier today or yesterday, so your totals and streak stay right." },

  { route: "/social", target: "crew-board", moji: "crown", title: "The daily board", body: "Friends rank by percent of their own goal. Tap someone to see their level, cheer or nudge them." },
  { route: "/social", target: "crew-add", moji: "crew", title: "Add your people", body: "Search by name, or send a friend your invite link. Requests show up under the bell." },
  { route: "/social", target: "crew-groups", moji: "party", title: "Groups", body: "Start one for your team, office or family. Each group has its own chat and leaderboard." },
  { route: "/social", target: "crew-challenges", moji: "trophy", title: "Challenges", body: "Race friends for a few days. Everyone chases their own goal, so anyone can win." },

  { route: "/profile", target: "profile-level", moji: "star", title: "Levels and achievements", body: "Achievements and tag taps earn points that raise your level. Tap either one to see what's next." },
  { route: "/profile", target: "profile-plan", moji: "target", title: "Make it yours", body: "Set your goal and schedule, save the bottles you use, and add any supplements you take." },
  { route: "/profile", target: "profile-connect", moji: "bolt", title: "Let it run itself", body: "Pair your Fathom tag, choose when reminders come, and link Apple Health or WHOOP." },
  { route: "/profile", target: "profile-account", moji: "check", title: "You're in control", body: "Choose whether friends see your totals. You can replay this tour from here any time." },
];

/** What's new: the short tour for people who already know the app. */
const NEWS_STEPS: Step[] = [
  ...STEPS.filter((s) => ["quick", "why", "trends"].includes(s.target)),
  { route: "/social", target: "crew", moji: "crew", title: "Better with friends", body: "Add friends, chat in a group, or race in a challenge. Requests and invites show up under the bell." },
];

/** Bump when NEWS_STEPS change, and move the date: accounts made after it get the full tour instead. */
const NEWS = { version: 2, before: "2027-01-01" };
const newsKey = (userId: string) => `fathom:tour:${NEWS.version}:${userId}`;
/** Has this account, older than the latest features, not seen them on this device yet? */
async function newsDue(userId: string) {
  try {
    if (localStorage.getItem(newsKey(userId))) return false;
    const { data } = await sb.auth.getSession();
    const made = data.session?.user.created_at;
    return !!made && made < NEWS.before;
  } catch { return false; }
}

/** full: everything. returning: everything, after 60+ days away. news: only what's new. */
type Mode = "full" | "returning" | "news";

const PAD = 8;
const TAB: Record<string, { name: string; icon: IconName; line: string }> = {
  "/": { name: "Home", icon: "home", line: "Your day so far" },
  "/trends": { name: "Trends", icon: "trends", line: "How you're doing over time" },
  "/manual-log": { name: "Log", icon: "plus", line: "Add any drink, any time" },
  "/social": { name: "Crew", icon: "crew", line: "Friends, groups and challenges" },
  "/profile": { name: "Profile", icon: "user", line: "Your level, goal and settings" },
};
/** How long the new tab's name stays up when the tour changes tabs, so the change is hard to miss. */
const ARRIVE_MS = 1300;
const EASE = [0.32, 0.72, 0, 1] as const;
/** Extra page height while the tour is up, so even the last thing on a page can scroll clear of the card. */
const ROOM = "70vh";

export function startTour() { window.dispatchEvent(new Event("tally:tour")); }

/** Home's quick log fires this on success (0192), so the tour's "Log in one tap" step can react to a real log. */
export const LOGGED_EVENT = "tally:logged";
export function announceLogged() { window.dispatchEvent(new Event(LOGGED_EVENT)); }

/** Is the tour on screen right now (for code outside React, like the achievement hold). */
let tourOpenNow = false;
export function isTourOpen() { return tourOpenNow; }

// Something on Today that must be answered first (the first-sip card, 0138) can hold the automatic tour.
// A held tour waits and opens when the hold is released; a manual start from Profile is never held.
// Holds are keyed so the first-sip card and an achievement sheet (0138 review) can overlap without releasing each other.
const holds = new Set<string>();
let tourHeld = false;
export function holdTour(on: boolean, key = "firstsip") {
  if (on) holds.add(key); else holds.delete(key);
  const next = holds.size > 0;
  if (tourHeld === next) return;
  tourHeld = next;
  window.dispatchEvent(new Event("tally:tour-hold"));
}

const onEvent = (name: string) => (f: () => void) => { window.addEventListener(name, f); return () => window.removeEventListener(name, f); };
const onTourOpen = onEvent("tally:tour-open"), onTourTarget = onEvent("tally:tour-target");

/** True while the tour is on screen; Home keeps tour targets (the coach card) rendered for it (0139), and Trends shows sample data to new accounts. */
export function useTourOpen() { return useSyncExternalStore(onTourOpen, isTourOpen, () => false); }

/** What the tour is pointing at, or null when it isn't showing. Crew opens the matching section for it. */
let tourTarget: string | null = null;
export function useTourTarget() { return useSyncExternalStore(onTourTarget, () => tourTarget, () => null); }
function setTourTarget(t: string | null) {
  if (tourTarget === t) return;
  tourTarget = t;
  window.dispatchEvent(new Event("tally:tour-target"));
}
/** Steps on the same page that swap its content, so the tour fades between them instead of gliding. */
const viewOf = (t: string | null) => (t === "crew-groups" || t === "crew-challenges" ? t : "");

type Box = { x: number; y: number; w: number; h: number };
const findTargets = (t: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour~="${t}"]`)].filter((el) => el.getClientRects().length);
/** The box around all the targets, in page coordinates. */
function pageBox(els: HTMLElement[]): Box {
  const rs = els.map((el) => el.getBoundingClientRect());
  const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
  return { x, y: y + window.scrollY, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y };
}
/** Where to scroll, and where the spotlight ends up, so the target sits in the space above the card. Doesn't scroll if it already does. */
function plan(els: HTMLElement[], stage: DOMRect): { scroll: number; hole: Box } {
  const b = pageBox(els), h = b.h + PAD * 2, top = b.y - PAD;
  const at = top - window.scrollY;
  const fits = at >= stage.top && at + h <= stage.bottom;
  const want = fits ? window.scrollY : top - stage.top - Math.max(0, (stage.height - h) / 2);
  const scroll = Math.max(0, Math.min(want, document.documentElement.scrollHeight - window.innerHeight));
  const y = top - scroll, x = Math.max(6, b.x - PAD);
  // A target taller than the space shows its top part.
  return { scroll, hole: { x, y, w: Math.min(window.innerWidth - 6, b.x + b.w + PAD) - x, h: Math.max(0, Math.min(h, stage.bottom - y)) } };
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** `ready` is false while the launch screen is up, so the tour never opens over it. */
export function AppTour({ userId, ready }: { userId: string; ready: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("full");
  const steps = mode === "news" ? NEWS_STEPS : STEPS;
  const [i, setI] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // An automatic tour waits until the user is on Today, so deep links (group invites, notifications) aren't hijacked.
  const deferred = useRef<Mode | null>(null);
  const auto = useRef(false);
  const [holdTick, setHoldTick] = useState(0);
  const modeRef = useRef<Mode>("full");
  useEffect(() => { modeRef.current = mode; }, [mode]);

  // Decide once per app open whether to show the tour (the server decides: first session, or 60+ days away).
  // Everyone else gets What's new once.
  useEffect(() => {
    let alive = true;
    sb.rpc("app_checkin").then(async ({ data }) => {
      if (!alive || !data) return;
      const m: Mode = !data.show_tour ? "news" : data.reason === "returning" ? "returning" : "full";
      if (m === "news" && (!(await newsDue(userId)) || !alive || tourOpenNow)) return;
      if (window.location.pathname !== "/" || tourHeld) { deferred.current = m; if (tourHeld) setHoldTick((t) => t + 1); return; }
      auto.current = true;
      setMode(m);
      setI(0); setOpen(true);
    });
    // A manual start also answers a pending automatic one, so it doesn't reopen at step 1 after Skip.
    const manual = () => { deferred.current = null; auto.current = false; setMode("full"); setI(0); setOpen(true); };
    // A hold that lands just after an automatic tour opened (Today's data loads after check-in) puts it back on hold.
    const hold = () => {
      setHoldTick((t) => t + 1);
      if (tourHeld && auto.current) { setOpen((o) => { if (o) deferred.current = modeRef.current; return false; }); auto.current = false; }
    };
    window.addEventListener("tally:tour", manual);
    window.addEventListener("tally:tour-hold", hold);
    return () => { alive = false; window.removeEventListener("tally:tour", manual); window.removeEventListener("tally:tour-hold", hold); };
  }, [userId]);
  useEffect(() => { tourOpenNow = open; window.dispatchEvent(new CustomEvent("tally:tour-open", { detail: open })); }, [open]);

  // 0192: for someone with no logs ever, the "Log in one tap" step lets taps through to the spotlit buttons.
  // Null until known; a failed check keeps the step non-interactive.
  const [noLogs, setNoLogs] = useState<boolean | null>(null);
  const [logged, setLogged] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    sb.from("water_entries").select("id", { count: "exact", head: true }).eq("user_id", userId)
      .then(({ count, error }) => { if (alive) setNoLogs(!error && (count ?? 0) === 0); }, () => { if (alive) setNoLogs(false); });
    return () => { alive = false; };
  }, [open, userId]);

  useEffect(() => {
    if (pathname !== "/" || !deferred.current || open || tourHeld) return;
    const t = setTimeout(() => {
      const d = deferred.current; if (!d || tourHeld) return;
      deferred.current = null; auto.current = true;
      setMode(d); setI(0); setOpen(true);
    }, 0);
    return () => clearTimeout(t);
  }, [pathname, open, holdTick]);

  const step = steps[i];
  const stepKey = `${mode}:${i}`;
  // The under-13 gate owns the screen; the tour never shows over it, so two focus traps can't fight (0150).
  const gated = useAgeBand() === "under13";
  const shown = open && ready && !!step && !gated;
  const reduceMotion = useReducedMotion();

  // Someone with no logs yet can log right on the "Log in one tap" step.
  const askLog = shown && step.target === "quick" && noLogs === true;
  useEffect(() => {
    if (!askLog) return;
    const f = () => { setLogged(true); haptic(); };
    window.addEventListener(LOGGED_EVENT, f);
    return () => window.removeEventListener(LOGGED_EVENT, f);
  }, [askLog]);

  // The spotlight. `shut` is 1 while it's closed: the whole screen is dim, and the page can change underneath unseen.
  const x = useMotionValue(0), y = useMotionValue(0), w = useMotionValue(0), h = useMotionValue(0), shut = useMotionValue(1);
  const lit = useTransform(shut, (v) => 1 - v), curtain = useTransform(shut, (v) => v * 0.75);
  // Where the spotlight came to rest, and for which step.
  const [landed, setLanded] = useState<{ key: string; hole: Box } | null>(null);
  const settled = useRef(false), leaving = useRef(false);
  // The tab the tour is changing to, while its name is up.
  const [arriving, setArriving] = useState<string | null>(null);
  const [rerun, setRerun] = useState(0);

  // One move per step. On the same page, the page and the spotlight glide together. Going to another tab (or Crew section),
  // the spotlight closes, the page changes and stops moving, then it opens again on the new target. A new tab shows its name
  // in between. The card never moves.
  useEffect(() => {
    if (!shown || leaving.current) return;
    const { route, target } = step;
    let dead = false, ctl: { stop: () => void } | null = null;
    const play = (from: number, to: number, duration: number, onUpdate: (v: number) => void) => new Promise<void>((done) => {
      ctl = animate(from, to, { duration, ease: EASE, onUpdate, onComplete: () => done() });
    });
    const setHole = (b: Box) => { x.set(b.x); y.set(b.y); w.set(b.w); h.set(b.h); };
    const ready = () => (window.location.pathname === route ? findTargets(target) : []);
    /** Waits for the target to exist and hold still, since a page can still be loading. */
    const still = async (hold: number) => {
      let last = "", since = Date.now();
      for (const end = Date.now() + 5000; Date.now() < end && !dead; await sleep(40)) {
        const els = ready();
        if (!els.length) { last = ""; continue; }
        const b = pageBox(els), at = [b.x, b.y, b.w, b.h].map(Math.round).join();
        if (at !== last) { last = at; since = Date.now(); }
        if (Date.now() - since >= hold) return els;
      }
      return ready();
    };
    settled.current = false;
    (async () => {
      const cut = !!reduceMotion || shut.get() > 0.01 || window.location.pathname !== route || viewOf(tourTarget) !== viewOf(target);
      const moved = window.location.pathname !== route, began = Date.now();
      setArriving(moved ? route : null);
      if (cut && shut.get() < 1) await play(shut.get(), 1, 0.2, (v) => shut.set(v));
      if (dead) return;
      setTourTarget(target);
      if (moved) router.push(route, { scroll: false });
      const els = await still(cut ? 160 : 0);
      if (moved && !dead) await sleep(Math.max(0, ARRIVE_MS - (Date.now() - began)));
      if (dead || !stageRef.current) return;
      setArriving(null);
      if (!els.length) return; // nothing to point at (offline, say): the card still explains it
      if (moved) window.scrollTo(0, 0);
      const to = plan(els, stageRef.current.getBoundingClientRect());
      if (cut) {
        window.scrollTo(0, to.scroll); setHole(to.hole);
        await play(1, 0, 0.3, (v) => shut.set(v));
      } else {
        const s0 = window.scrollY, h0: Box = { x: x.get(), y: y.get(), w: w.get(), h: h.get() };
        const mix = (a: number, b: number, t: number) => a + (b - a) * t;
        await play(0, 1, 0.5, (t) => {
          window.scrollTo(0, mix(s0, to.scroll, t));
          setHole({ x: mix(h0.x, to.hole.x, t), y: mix(h0.y, to.hole.y, t), w: mix(h0.w, to.hole.w, t), h: mix(h0.h, to.hole.h, t) });
        });
      }
      if (dead) return;
      settled.current = true;
      setLanded({ key: stepKey, hole: to.hole });
    })();
    // After landing, stay on the target if the page shifts under it. Only a shift that hides it scrolls the page again.
    const follow = () => {
      if (!settled.current || leaving.current || !stageRef.current) return;
      const els = ready();
      if (!els.length) return;
      const to = plan(els, stageRef.current.getBoundingClientRect());
      if (Math.abs(to.scroll - window.scrollY) > 4) { settled.current = false; setRerun((n) => n + 1); return; }
      setHole(to.hole);
      setLanded((l) => (l && l.key === stepKey && l.hole.x === to.hole.x && l.hole.y === to.hole.y && l.hole.w === to.hole.w && l.hole.h === to.hole.h ? l : { key: stepKey, hole: to.hole }));
    };
    const ro = new ResizeObserver(follow);
    ro.observe(document.body);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, { passive: true });
    return () => { dead = true; ctl?.stop(); ro.disconnect(); window.removeEventListener("resize", follow); window.removeEventListener("scroll", follow); };
  }, [shown, step, stepKey, rerun, reduceMotion, router, x, y, w, h, shut]);
  // Safety net: the phone's back button left the step's page. Go there again.
  useEffect(() => {
    if (!shown || !settled.current || leaving.current || pathname === step.route) return;
    const t = setTimeout(() => setRerun((n) => n + 1), 0);
    return () => clearTimeout(t);
  }, [shown, pathname, step]);

  // While the tour is up: room to scroll below the page, and a clean start for the next time it opens.
  useEffect(() => {
    if (!shown) return;
    const body = document.body;
    body.style.paddingBottom = ROOM;
    return () => {
      setTourTarget(null); shut.set(1); settled.current = false; setLanded(null); setArriving(null);
      // Skipped far down a page: ease back up to its real end before taking the extra room away.
      const end = Math.max(0, document.documentElement.scrollHeight - parseFloat(getComputedStyle(body).paddingBottom) - window.innerHeight);
      const over = window.scrollY > end + 1;
      if (over) window.scrollTo({ top: end, behavior: "smooth" });
      setTimeout(() => { if (!tourTarget) body.style.paddingBottom = ""; }, over ? 500 : 0);
    };
  }, [shown, shut]);

  // The bottom bar stays lit below the card (app-shell), so the card sits just above it.
  const [navH, setNavH] = useState(84);
  useEffect(() => {
    const nav = document.querySelector("nav[aria-label=Primary]");
    if (!shown || !nav) return;
    const ro = new ResizeObserver(() => setNavH(nav.getBoundingClientRect().height));
    ro.observe(nav);
    return () => ro.disconnect();
  }, [shown]);

  /** Skip closes the tour where you are. Finishing it goes back to Home. */
  async function finish(home: boolean) {
    if (leaving.current) return;
    leaving.current = true;
    try { localStorage.setItem(newsKey(userId), "1"); } catch { /* storage disabled */ }
    void sb.rpc("complete_tour").then(() => {}, () => {});
    if (home && window.location.pathname !== "/") {
      await animate(shut, 1, { duration: 0.2 });
      router.push("/", { scroll: false });
      for (let n = 0; n < 50 && !(window.location.pathname === "/" && findTargets("dial").length); n++) await sleep(40);
    }
    if (home) window.scrollTo(0, 0);
    setOpen(false);
    leaving.current = false;
  }
  const go = (k: number) => { setLogged(false); setI(k); };
  const next = () => { haptic(); if (i >= steps.length - 1) void finish(true); else go(i + 1); };
  const back = () => { haptic(); go(Math.max(0, i - 1)); };
  // A stray second tap on the page while it's still moving shouldn't skip a step. The Next button always works.
  const tapPage = () => { if (settled.current) next(); };

  // Focus moves to the step card and stays there, Escape skips, and the app behind is inert while the tour is up (0150).
  // On the interactive log step the spotlit buttons must stay reachable (taps and VoiceOver), so no inert or focus trap there.
  useModalFocus(shown && !askLog, cardRef, () => { void finish(false); });
  useInertApp(shown && !askLog);

  const didLog = askLog && logged;
  const copy = (s: Step, k: number) => {
    const back = k === 0 && mode === "returning";
    if (s.target === "quick" && didLog) return { moji: "check" as MojiName, title: "Logged", body: "That's all it takes. Every tap adds to today's ring." };
    return {
      moji: s.moji,
      title: back ? "Welcome back" : s.title,
      body: back ? `It's been a while, so here's a quick refresher. ${s.body}`
        : s.target === "quick" && noLogs ? "Tap a bottle button now if you've had water, or tap your Fathom tag with your phone." : s.body,
    };
  };
  const chapters = useMemo(() => [...new Set(steps.map((s) => s.route))].map((route) => ({ route, first: steps.findIndex((s) => s.route === route), count: steps.filter((s) => s.route === route).length })), [steps]);
  const chapter = chapters.find((c) => c.route === step?.route);
  // Interactive step: four blockers around the hole instead of one over everything, so the hole is tappable.
  const hole = askLog && landed?.key === stepKey ? landed.hole : null;
  const blockers = hole && [
    { left: 0, top: 0, width: "100%", height: Math.max(0, hole.y) },
    { left: 0, top: hole.y + hole.h, width: "100%", bottom: 0 },
    { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h },
    { left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h },
  ];

  return (
    <AnimatePresence>
      {shown && chapter && (
        <motion.div key="tour" className={`fixed inset-0 z-[100] overflow-hidden ${blockers ? "pointer-events-none" : ""}`} role="dialog" aria-modal={!askLog} aria-label="App tour"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          {/* Dim layer with a spotlight cut out around the target */}
          <motion.div data-hole aria-hidden className="absolute rounded-[22px]" style={{ left: x, top: y, width: w, height: h, boxShadow: "0 0 0 9999px rgba(17,20,36,0.7)" }}>
            <motion.div className="absolute inset-0 rounded-[22px] bg-[rgba(17,20,36,0.7)]" style={{ opacity: shut }} />
            <motion.div className="absolute inset-0 rounded-[22px] border-2 border-[rgba(47,211,240,0.9)]" style={{ opacity: lit }} />
          </motion.div>
          <motion.div aria-hidden className="absolute inset-0 bg-[#111424]" style={{ opacity: curtain }} />
          <div aria-hidden className={`absolute inset-0 bg-[#111424] transition-opacity duration-200 ${arriving ? "opacity-85" : "opacity-0"}`} />
          {/* Block taps and scrolling on the app underneath */}
          {blockers
            ? blockers.map((b, k) => <div key={k} className="pointer-events-auto absolute touch-none" style={b} onClick={tapPage} />)
            : <div className="absolute inset-0 touch-none" onClick={tapPage} />}

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center px-4 pt-[calc(env(safe-area-inset-top)+12px)]" style={{ paddingBottom: navH + 24 }}>
            {/* The space targets are shown in */}
            <div ref={stageRef} className="mb-4 grid min-h-0 w-full flex-1 place-items-center" aria-hidden>
              <AnimatePresence>
                {arriving && (
                  <motion.div key={arriving} className="col-start-1 row-start-1 flex flex-col items-center text-center text-white [text-shadow:none]"
                    initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                    <span className="grid h-20 w-20 place-items-center rounded-full bg-hydro text-white"><Icon name={TAB[arriving].icon} size={38} /></span>
                    <p className="num mt-4 text-[44px] font-bold uppercase leading-none tracking-wide">{TAB[arriving].name}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div ref={cardRef} tabIndex={-1} className="pointer-events-auto w-full max-w-[420px] shrink-0 rounded-[24px] border border-line bg-white p-4 shadow-2xl outline-none">
              <div className="flex items-center justify-between">
                <p className="caps flex items-center gap-1.5 text-[0.75rem] text-hydro">
                  <Icon name={TAB[step.route].icon} size={15} />{TAB[step.route].name}
                  <span className="ml-0.5 text-ink-3">{mode === "news" ? "What's new" : `${i - chapter.first + 1} of ${chapter.count}`}</span>
                </p>
                <button type="button" onClick={() => void finish(false)} className="-my-3 -mr-2 px-2 py-3 text-[0.8125rem] font-medium text-ink-3">Skip</button>
              </div>
              {/* Every step's text is laid out, unseen, in the same cell, so the card is as tall as the longest and never resizes. */}
              <div className="mt-3 grid" aria-live="polite">
                <div aria-hidden={!arriving} className={`col-start-1 row-start-1 flex items-start gap-3 transition-opacity duration-200 ${arriving ? "opacity-100" : "invisible opacity-0"}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center text-hydro"><Icon name={TAB[arriving ?? step.route].icon} size={26} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[1.125rem] font-semibold leading-tight">Now on {TAB[arriving ?? step.route].name}</p>
                    <p className="mt-1 text-[0.875rem] leading-relaxed text-ink-2">{TAB[arriving ?? step.route].line}</p>
                  </div>
                </div>
                {steps.map((s, k) => {
                  const c = copy(s, k), on = k === i && !arriving;
                  return (
                    <div key={k} aria-hidden={!on} className={`col-start-1 row-start-1 flex items-start gap-3 ${on ? "opacity-100 transition-opacity duration-200" : "invisible opacity-0"}`}>
                      <Moji name={c.moji} size={36} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[1.125rem] font-semibold leading-tight">{c.title}</p>
                        <p className="mt-1 text-[0.875rem] leading-relaxed text-ink-2">{c.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center gap-3">
                {/* One bar per tab */}
                <div className="flex flex-1 gap-1" role="img" aria-label={`Step ${i + 1} of ${steps.length}`}>
                  {chapters.map((c) => (
                    <span key={c.route} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/15">
                      <span className="block h-full origin-left rounded-full bg-hydro transition-transform duration-300" style={{ transform: `scaleX(${Math.max(0, Math.min(1, (i + 1 - c.first) / c.count))})` }} />
                    </span>
                  ))}
                </div>
                <button type="button" onClick={back} className={`h-10 px-2 text-[0.875rem] text-ink-3 ${i === 0 ? "invisible" : ""}`}>Back</button>
                <button type="button" onClick={next} className="h-10 min-w-[84px] rounded-full bg-hydro px-5 text-[0.875rem] font-semibold text-white transition active:scale-95">
                  {i < steps.length - 1 ? "Next" : "Done"}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
