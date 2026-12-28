"use client";

import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { Moji, MojiName } from "@/components/tallymoji";
import { haptic } from "@/components/ui";

type Step = { route: string; target?: string; moji: MojiName; title: string; body: string };

// One stop per tab, in nav order. Keep this at 10 steps or fewer.
const STEPS: Step[] = [
  { route: "/", moji: "drop", title: "Welcome to Fathom", body: "A quick tour of each tab. You can skip any time." },
  { route: "/", target: "dial", moji: "target", title: "Today", body: "The ring fills as you drink, and the marker shows where you should be by now. Log a bottle in one tap below it." },
  { route: "/", target: "goal", moji: "dumbbell", title: "A goal that adapts", body: "Workouts, hot days, short sleep and caffeine raise today's goal. The breakdown shows exactly why." },
  { route: "/", target: "coach", moji: "sparkle", title: "Your coach", body: "Ask anything, get reminders at the right time, or tell it what you drank and it fills in your logs." },
  { route: "/trends", target: "trends", moji: "up", title: "Trends", body: "Your streaks, weekly patterns and the times of day you drink most." },
  { route: "/manual-log", target: "log", moji: "bottle", title: "Log", body: "Enter any amount and drink type. Have a Fathom tag? Tap your bottle instead and it logs automatically." },
  { route: "/social", target: "crew", moji: "crew", title: "Crew", body: "See how you stack up with friends, join groups, start challenges and nudge anyone falling behind." },
  { route: "/profile", target: "profile", moji: "shield", title: "Profile", body: "Set your goal, bottles, coach and health sync. You can replay this tour from here." },
  { route: "/", moji: "rocket", title: "You're all set", body: "Log your first drink and start your streak today." },
];

const PAD = 8;

export function startTour() { window.dispatchEvent(new Event("tally:tour")); }

export function AppTour({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Decide once per app open whether to show the tour (server decides: first session, or 60+ days away).
  useEffect(() => {
    let alive = true;
    sb.rpc("app_checkin").then(({ data }) => {
      if (!alive || !data?.show_tour) return;
      setReturning(data.reason === "returning");
      setI(0); setOpen(true);
    });
    const manual = () => { setReturning(false); setI(0); setOpen(true); };
    window.addEventListener("tally:tour", manual);
    return () => { alive = false; window.removeEventListener("tally:tour", manual); };
  }, [userId]);

  const step = STEPS[i];

  // Each step lives on its own tab; move there as the tour advances.
  useEffect(() => { if (open && step && pathname !== step.route) router.push(step.route); }, [open, step, pathname, router]);

  const measure = useCallback(() => {
    if (!step?.target) { setRect(null); return; }
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  // Find the target (the Today page may still be loading), scroll it into view, then measure.
  useLayoutEffect(() => {
    if (!open || !step) return;
    let tries = 0, timer: ReturnType<typeof setTimeout>;
    const find = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
      if (step.target && (!el || pathname !== step.route) && tries++ < 50) { timer = setTimeout(find, 100); return; }
      if (!step.target) window.scrollTo({ top: 0, behavior: "smooth" });
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
      timer = setTimeout(measure, el ? 380 : 0);
    };
    find();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure); };
  }, [open, step, measure, pathname]);

  async function finish() {
    setOpen(false);
    if (pathname !== "/") router.push("/");
    window.scrollTo({ top: 0, behavior: "smooth" });
    await sb.rpc("complete_tour");
  }
  // Changing tabs: drop the old spotlight so it doesn't hover over the previous page while the next one loads.
  const go = (k: number) => { if (STEPS[k].route !== step.route) setRect(null); setI(k); };
  const next = () => { haptic(); if (i >= STEPS.length - 1) finish(); else go(i + 1); };
  const back = () => { haptic(); go(Math.max(0, i - 1)); };

  if (!open || !step) return null;

  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const hole = rect && { x: rect.left - PAD, y: rect.top - PAD, w: rect.width + PAD * 2, h: rect.height + PAD * 2 };
  const cardBelow = hole ? hole.y + hole.h / 2 < vh / 2 : false;
  const title = i === 0 && returning ? "Welcome back" : step.title;
  const body = i === 0 && returning ? "It's been a while, and Fathom has grown. Here's a quick look at what's new and where everything lives." : step.body;

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label="App tour">
      {/* Dim layer with a spotlight cut out around the target */}
      <motion.div
        className="absolute rounded-[22px]"
        initial={false}
        animate={hole ? { left: hole.x, top: hole.y, width: hole.w, height: hole.h, opacity: 1 } : { left: "50%", top: "40%", width: 0, height: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 30 }}
        style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,0.78)", outline: hole ? "2px solid rgba(47,211,240,0.9)" : "none", outlineOffset: 0 }}
      />
      {/* Block taps on the app underneath */}
      <div className="absolute inset-0" onClick={next} />

      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: cardBelow ? -12 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="absolute inset-x-0 mx-auto w-[calc(100%-32px)] max-w-[420px] rounded-[24px] border border-line bg-surface p-5 shadow-2xl"
          style={hole
            ? cardBelow ? { top: Math.min(hole.y + hole.h + 16, vh - 260) } : { bottom: Math.max(vh - hole.y + 16, 16) }
            : { top: "50%", transform: "translateY(-50%)" }}
        >
          <div className="flex items-start gap-3">
            <Moji name={step.moji} size={36} />
            <div className="min-w-0 flex-1">
              <p className="text-[18px] font-semibold leading-tight">{title}</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{body}</p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
              {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-hydro" : "w-1.5 bg-ink/20"}`} />)}
            </div>
            {i === 0 ? (
              <button type="button" onClick={finish} className="px-2 text-[14px] text-ink-3">Skip</button>
            ) : (
              <button type="button" onClick={back} className="px-2 text-[14px] text-ink-3">Back</button>
            )}
            <button type="button" onClick={next} className="h-10 rounded-full bg-hydro px-5 text-[14px] font-semibold text-white active:scale-95">
              {i === 0 ? "Show me" : i === STEPS.length - 1 ? "Let's go" : "Next"}
            </button>
          </div>
          {i > 0 && i < STEPS.length - 1 && (
            <button type="button" onClick={finish} className="absolute right-4 top-4 text-[12px] text-ink-3">Skip</button>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
