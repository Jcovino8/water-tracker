"use client";

import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { Moji, MojiName } from "@/components/tallymoji";
import { haptic, useInertApp, useModalFocus } from "@/components/ui";
import { useAgeBand } from "@/components/age-gate";

type Step = { route: string; target?: string; moji: MojiName; title: string; body: string };

// Four in-place stops on Today (0028): teach in context and get the user to their first log fast.
// The route/hand-off machinery stays so a step can point at another tab later, but none do now.
const STEPS: Step[] = [
  { route: "/", target: "dial", moji: "target", title: "Today", body: "The ring fills as you drink. The marker shows where you should be by now." },
  { route: "/", target: "quick", moji: "bottle", title: "Log in one tap", body: "Tap a bottle button, or tap your Fathom tag with your phone." },
  { route: "/", target: "goal", moji: "dumbbell", title: "A goal that adapts", body: "Workouts, heat, short sleep and caffeine can raise today's goal. The breakdown shows what changed." },
  { route: "/", target: "coach", moji: "sparkle", title: "Your coach", body: "Ask anything, get reminders at the right time, or tell it what you drank." },
];

const PAD = 8;
const TAB: Record<string, string> = { "/": "Today", "/trends": "Trends", "/manual-log": "Log", "/social": "Crew", "/profile": "Profile" };
/** How long the tour lingers on the bottom-bar tab before switching, so users see where it's going. */
const HANDOFF_MS = 1100;

export function startTour() { window.dispatchEvent(new Event("tally:tour")); }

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

export function AppTour({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  // "handoff": spotlighting the bottom-bar tab we're about to open. "page": the step's own target.
  const [phase, setPhase] = useState<"page" | "handoff">("page");
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(190);

  // An automatic tour waits until the user is on Today, so deep links (group invites, notifications) aren't hijacked.
  const deferred = useRef<{ returning: boolean } | null>(null);
  const auto = useRef(false);
  const [holdTick, setHoldTick] = useState(0);
  const returningRef = useRef(false);
  useEffect(() => { returningRef.current = returning; }, [returning]);

  // Decide once per app open whether to show the tour (server decides: first session, or 60+ days away).
  useEffect(() => {
    let alive = true;
    sb.rpc("app_checkin").then(({ data }) => {
      if (!alive || !data?.show_tour) return;
      const ret = data.reason === "returning";
      if (window.location.pathname !== "/" || tourHeld) { deferred.current = { returning: ret }; if (tourHeld) setHoldTick((t) => t + 1); return; }
      auto.current = true;
      setReturning(ret);
      setI(0); setOpen(true);
    });
    const manual = () => { auto.current = false; setReturning(false); setI(0); setOpen(true); };
    // A hold that lands just after an automatic tour opened (Today's data loads after check-in) puts it back on hold.
    const hold = () => {
      setHoldTick((t) => t + 1);
      if (tourHeld && auto.current) { setOpen((o) => { if (o) deferred.current = { returning: returningRef.current }; return false; }); auto.current = false; }
    };
    window.addEventListener("tally:tour", manual);
    window.addEventListener("tally:tour-hold", hold);
    return () => { alive = false; window.removeEventListener("tally:tour", manual); window.removeEventListener("tally:tour-hold", hold); };
  }, [userId]);
  useEffect(() => { window.dispatchEvent(new CustomEvent("tally:tour-open", { detail: open })); }, [open]);

  useEffect(() => {
    if (pathname !== "/" || !deferred.current || open || tourHeld) return;
    const t = setTimeout(() => {
      const d = deferred.current; if (!d || tourHeld) return;
      deferred.current = null; auto.current = true;
      setReturning(d.returning); setI(0); setOpen(true);
    }, 0);
    return () => clearTimeout(t);
  }, [pathname, open, holdTick]);

  const step = STEPS[i];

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
  }, [open]);

  const measure = useCallback(() => {
    if (!target) { setRect(null); return; }
    const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
    if (el) setRect(el.getBoundingClientRect()); // keep the last spotlight until the new target exists
  }, [target]);

  // Find the target (the Today page may still be loading), scroll it into view, then measure.
  useLayoutEffect(() => {
    if (!open || !step) return;
    let tries = 0, timer: ReturnType<typeof setTimeout>;
    const find = () => {
      if (phase === "handoff") { timer = setTimeout(measure, 0); return; } // bottom bar is fixed; no scrolling
      const el = target ? document.querySelector<HTMLElement>(`[data-tour="${target}"]`) : null;
      if (target && (!el || pathname !== step.route) && tries++ < 50) { timer = setTimeout(find, 100); return; }
      if (!target) window.scrollTo({ top: 0, behavior: "smooth" });
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
      timer = setTimeout(measure, el ? 380 : 0);
    };
    find();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure); };
  }, [open, step, measure, pathname, phase, target]);

  async function finish() {
    setOpen(false);
    setPhase("page");
    if (pathname !== "/") router.push("/");
    window.scrollTo({ top: 0, behavior: "smooth" });
    await sb.rpc("complete_tour");
  }
  // Changing tabs: drop the old spotlight so it doesn't hover over the previous page while the next one loads.
  const go = (k: number) => {
    if (phase === "handoff") return; // let the tab switch finish first
    setPhase(STEPS[k].route !== step.route ? "handoff" : "page");
    setI(k);
  };
  const next = () => { haptic(); if (i >= STEPS.length - 1) finish(); else go(i + 1); };
  const back = () => { haptic(); go(Math.max(0, i - 1)); };

  // Focus moves to the step card and stays there, Escape skips, and the app behind is inert while the tour is up (0150).
  // The under-13 gate owns the screen; the tour never shows over it, so two focus traps can't fight (0150).
  const gated = useAgeBand() === "under13";
  const shown = open && !!step && !gated;
  useModalFocus(shown, cardRef, () => { void finish(); });
  useInertApp(shown);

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
  const title = handoff ? `Next: ${tabName}` : i === 0 && returning ? "Welcome back" : step.title;
  const body = handoff ? `Opening the ${tabName} tab. Tap it in the bar below any time to come back here.`
    : i === 0 && returning ? `It's been a while, so here's a quick refresher. ${step.body}` : step.body;
  const moji: MojiName = handoff ? "rocket" : step.moji;

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label="App tour">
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
      <div className="absolute inset-0" onClick={next} />

      <motion.div
        ref={cardRef}
        tabIndex={-1}
        initial={false}
        animate={{ top: cardTop }}
        transition={{ type: "spring", stiffness: 170, damping: 26, mass: 0.9 }}
        className="absolute inset-x-0 mx-auto w-[calc(100%-32px)] max-w-[420px] rounded-[24px] border border-line bg-surface p-5 shadow-2xl outline-none"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${i}-${phase}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
          <div className="flex items-start gap-3">
            <Moji name={moji} size={36} />
            <div className="min-w-0 flex-1">
              <p className="text-[1.125rem] font-semibold leading-tight">{title}</p>
              <p className="mt-1.5 text-[0.875rem] leading-relaxed text-ink-2">{body}</p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex flex-1 gap-1" role="img" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
              {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-hydro" : "w-1.5 bg-ink/20"}`} />)}
            </div>
            {i === 0 ? (
              <button type="button" onClick={finish} className="px-2 text-[0.875rem] text-ink-3">Skip</button>
            ) : (
              <button type="button" onClick={back} className="px-2 text-[0.875rem] text-ink-3">Back</button>
            )}
            <button type="button" onClick={next} disabled={handoff} className="h-10 rounded-full bg-hydro px-5 text-[0.875rem] font-semibold text-white transition active:scale-95 disabled:opacity-50">
              {i === STEPS.length - 1 ? "Start" : "Next"}
            </button>
          </div>
          {i > 0 && i < STEPS.length - 1 && (
            <button type="button" onClick={finish} className="absolute right-4 top-4 text-[0.75rem] text-ink-3">Skip</button>
          )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
