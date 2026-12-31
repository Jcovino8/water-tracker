"use client";

import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { Moji, MojiName } from "@/components/tallymoji";
import { haptic, useInertApp, useModalFocus } from "@/components/ui";
import { useAgeBand } from "@/components/age-gate";

type Step = { route: string; target: string; moji: MojiName; title: string; body: string; isNew?: boolean };

// Logging comes second so a new user can have their first drink in before the rest (0028, 0192).
// `isNew` steps are the short "What's new" tour for people who already know the app.
const STEPS: Step[] = [
  { route: "/", target: "dial", moji: "target", title: "Your day at a glance", body: "The ring fills as you drink. The marker shows where you should be by now." },
  { route: "/", target: "quick", moji: "bottle", title: "Log in one tap", body: "Tap a button here, or tap your Fathom tag with your phone. To find any other drink by name, use the + below.", isNew: true },
  { route: "/", target: "why", moji: "heart", title: "Why it matters", body: "A research-backed reason to drink, picked for your day. When it pulses, there's a new one to tap.", isNew: true },
  { route: "/", target: "coach", moji: "sparkle", title: "Ask Fathom", body: "Your hydration coach. Ask a question, set a reminder, or just say what you drank." },
  { route: "/", target: "goal", moji: "dumbbell", title: "A goal that adapts", body: "Workouts, heat and short sleep can raise it. Link Apple Health or WHOOP in Profile to sync them." },
  { route: "/trends", target: "trends", moji: "flame", title: "Streaks and trends", body: "Your goal days, streak and average live here. Tap your streak for the last 14 days.", isNew: true },
  { route: "/social", target: "crew", moji: "crew", title: "Better with friends", body: "Add friends, chat in a group, or race in a challenge. Requests and invites show up under the bell.", isNew: true },
];

/** Bump when the What's new steps change, and move the date: accounts made after it get the full tour instead. */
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
const TAB: Record<string, string> = { "/": "Home", "/trends": "Trends", "/manual-log": "Log", "/social": "Crew", "/profile": "Profile" };
/** How long the tour lingers on the bottom-bar tab before switching, so users see where it's going. */
const HANDOFF_MS = 1100;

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

/** True while the tour is on screen; Home keeps tour targets (the coach card) rendered for it (0139). */
export function useTourOpen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = (e: Event) => setOn(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener("tally:tour-open", f);
    return () => window.removeEventListener("tally:tour-open", f);
  }, []);
  return on;
}

/** `ready` is false while the launch screen is up, so the tour never opens over it. */
export function AppTour({ userId, ready }: { userId: string; ready: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("full");
  const steps = useMemo(() => (mode === "news" ? STEPS.filter((s) => s.isNew) : STEPS), [mode]);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  // "handoff": spotlighting the bottom-bar tab we're about to open. "page": the step's own target.
  const [phase, setPhase] = useState<"page" | "handoff">("page");
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(190);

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
  const interactive = open && step?.target === "quick" && phase === "page" && noLogs === true;
  useEffect(() => {
    if (!interactive) return;
    const f = () => { setLogged(true); haptic(); };
    window.addEventListener(LOGGED_EVENT, f);
    return () => window.removeEventListener(LOGGED_EVENT, f);
  }, [interactive]);
  const reduceMotion = useReducedMotion();

  const tabName = step ? TAB[step.route] ?? "" : "";
  const target = phase === "handoff" ? `nav-${tabName.toLowerCase()}` : step?.target;

  // Hand-off: show the tab in the bottom bar, then open it.
  useEffect(() => {
    if (!open || !step || phase !== "handoff") return;
    const t = setTimeout(() => { router.push(step.route); setPhase("page"); }, HANDOFF_MS);
    return () => clearTimeout(t);
  }, [open, step, phase, router]);
  // Safety net (e.g. the tour opened on another tab): make sure we're on the step's page.
  useEffect(() => { if (open && step && phase === "page" && pathname !== step.route) router.push(step.route); }, [open, step, phase, pathname, router]);

  useLayoutEffect(() => {
    if (!cardRef.current) return;
    const ro = new ResizeObserver(([e]) => setCardH(e.contentRect.height + 40));
    ro.observe(cardRef.current);
    return () => ro.disconnect();
  }, [open, ready]);

  const measure = useCallback(() => {
    if (!target) { setRect(null); return; }
    const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
    if (el) setRect(el.getBoundingClientRect()); // keep the last spotlight until the new target exists
  }, [target]);

  // Find the target (the Today page may still be loading), scroll it into view, then measure.
  useLayoutEffect(() => {
    if (!open || !step || !ready) return;
    let tries = 0, moves = 0, checks = 0, timer: ReturnType<typeof setTimeout>;
    const find = () => {
      if (phase === "handoff") { timer = setTimeout(measure, 0); return; } // bottom bar is fixed; no scrolling
      const el = target ? document.querySelector<HTMLElement>(`[data-tour="${target}"]`) : null;
      if (target && (!el || pathname !== step.route) && tries++ < 50) { timer = setTimeout(find, 100); return; }
      if (!target) window.scrollTo({ top: 0, behavior: "smooth" });
      if (el) settle(el); else timer = setTimeout(measure, 0);
    };
    // Center the target, or on a short screen put it just under the card. A page that's still loading can drop the
    // scroll or push the target down, so check where it landed and go again.
    const settle = (el: HTMLElement) => {
      const vh = window.innerHeight, card = cardRef.current?.offsetHeight ?? 190, r = el.getBoundingClientRect();
      const centered = (vh - r.height) / 2;
      const off = r.top - (centered - PAD >= card + 32 ? centered : card + 32 + PAD);
      const room = off > 0 ? document.documentElement.scrollHeight - vh - window.scrollY : window.scrollY;
      if (Math.abs(off) > 12 && room > 4 && moves < 4) {
        window.scrollBy({ top: off, behavior: moves++ ? "auto" : "smooth" });
        timer = setTimeout(() => settle(el), 380);
        return;
      }
      measure();
      if (checks++ < 2) timer = setTimeout(() => settle(el), 500);
    };
    find();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure); };
  }, [open, ready, step, measure, pathname, phase, target]);

  async function finish() {
    setOpen(false);
    setPhase("page");
    try { localStorage.setItem(newsKey(userId), "1"); } catch { /* storage disabled */ }
    if (pathname !== "/") router.push("/");
    window.scrollTo({ top: 0, behavior: "smooth" });
    await sb.rpc("complete_tour");
  }
  // Changing tabs: drop the old spotlight so it doesn't hover over the previous page while the next one loads.
  const go = (k: number) => {
    if (phase === "handoff") return; // let the tab switch finish first
    setPhase(steps[k].route !== step.route ? "handoff" : "page");
    setLogged(false);
    setI(k);
  };
  const next = () => { haptic(); if (i >= steps.length - 1) finish(); else go(i + 1); };
  const back = () => { haptic(); go(Math.max(0, i - 1)); };

  // Focus moves to the step card and stays there, Escape skips, and the app behind is inert while the tour is up (0150).
  // The under-13 gate owns the screen; the tour never shows over it, so two focus traps can't fight (0150).
  const gated = useAgeBand() === "under13";
  const shown = open && ready && !!step && !gated;
  // On the interactive log step the spotlit buttons must stay reachable (taps and VoiceOver), so no inert or focus trap there.
  useModalFocus(shown && !interactive, cardRef, () => { void finish(); });
  useInertApp(shown && !interactive);

  if (!shown) return null;

  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const spot = target ? rect : null;
  const hole = spot && { x: spot.left - PAD, y: spot.top - PAD, w: spot.width + PAD * 2, h: spot.height + PAD * 2 };
  const cardBelow = hole ? hole.y + hole.h / 2 < vh / 2 : false;
  // One numeric top for every state so the card glides between positions instead of snapping.
  const cardTop = !hole ? Math.max(16, vh / 2 - cardH / 2)
    : cardBelow ? Math.min(hole.y + hole.h + 16, vh - cardH - 16)
    : Math.max(16, hole.y - 16 - cardH);
  const handoff = phase === "handoff";
  const didLog = interactive && logged;
  const title = handoff ? tabName : didLog ? "Logged" : i === 0 && mode === "returning" ? "Welcome back" : step.title;
  const body = handoff ? "You'll find it in the bar below."
    : didLog ? "That's all it takes. Every tap adds to today's ring."
    : interactive ? "Tap a bottle button now if you've had water, or tap your Fathom tag with your phone."
    : i === 0 && mode === "returning" ? `It's been a while, so here's a quick refresher. ${step.body}` : step.body;
  const moji: MojiName = handoff ? "rocket" : didLog ? "check" : step.moji;
  // Interactive step: four blockers around the hole instead of one over everything, so the hole is tappable.
  const blockers = interactive && hole
    ? [
        { left: 0, top: 0, width: "100%", height: Math.max(0, hole.y) },
        { left: 0, top: hole.y + hole.h, width: "100%", bottom: 0 },
        { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h },
        { left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h },
      ]
    : null;

  return (
    <div className={`fixed inset-0 z-[100] ${blockers ? "pointer-events-none" : ""}`} role="dialog" aria-modal={!blockers} aria-label="App tour">
      {/* Dim layer with a spotlight cut out around the target */}
      <motion.div
        className="absolute rounded-[22px]"
        initial={false}
        animate={hole ? { left: hole.x, top: hole.y, width: hole.w, height: hole.h, opacity: 1, borderRadius: handoff ? 999 : 22 } : { left: "50%", top: "40%", width: 0, height: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 170, damping: 26, mass: 0.9 }}
        style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,0.78)", outline: hole ? "2px solid rgba(47,211,240,0.9)" : "none", outlineOffset: 0 }}
      />
      {/* Pulse on the tab we're about to open */}
      {handoff && hole && (
        <motion.div className="pointer-events-none absolute rounded-full border-2 border-hydro"
          style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }}
          initial={{ opacity: 0.9, scale: 1 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 0.9, repeat: Infinity, ease: "easeOut" }} />
      )}
      {/* Block taps on the app underneath */}
      {blockers
        ? blockers.map((b, k) => <div key={k} className="pointer-events-auto absolute" style={b} onClick={next} />)
        : <div className="absolute inset-0" onClick={next} />}

      <motion.div
        ref={cardRef}
        tabIndex={-1}
        initial={false}
        animate={{ top: cardTop }}
        transition={{ type: "spring", stiffness: 170, damping: 26, mass: 0.9 }}
        className="pointer-events-auto absolute inset-x-0 mx-auto w-[calc(100%-32px)] max-w-[420px] rounded-[24px] border border-line bg-white/95 backdrop-blur-xl p-5 shadow-2xl outline-none"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${i}-${phase}-${didLog}`} initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
          <div className="flex items-start gap-3">
            <Moji name={moji} size={36} />
            <div className="min-w-0 flex-1" aria-live={interactive ? "polite" : undefined}>
              {mode === "news" && !handoff && <p className="caps mb-1 text-[0.625rem] text-hydro">What&apos;s new</p>}
              <p className="text-[1.125rem] font-semibold leading-tight">{title}</p>
              <p className="mt-1.5 text-[0.875rem] leading-relaxed text-ink-2">{body}</p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex flex-1 gap-1" role="img" aria-label={`Step ${i + 1} of ${steps.length}`}>
              {steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-hydro" : "w-1.5 bg-ink/20"}`} />)}
            </div>
            {i === 0 ? (
              <button type="button" onClick={finish} className="px-2 text-[0.875rem] text-ink-3">Skip</button>
            ) : (
              <button type="button" onClick={back} className="px-2 text-[0.875rem] text-ink-3">Back</button>
            )}
            <button type="button" onClick={next} disabled={handoff} className="h-10 rounded-full bg-hydro px-5 text-[0.875rem] font-semibold text-white transition active:scale-95 disabled:opacity-50">
              {i < steps.length - 1 ? "Next" : mode === "news" ? "Done" : "Start"}
            </button>
          </div>
          {i > 0 && i < steps.length - 1 && (
            <button type="button" onClick={finish} className="absolute right-4 top-4 text-[0.75rem] text-ink-3">Skip</button>
          )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
