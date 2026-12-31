"use client";

// The "why" bubble beside the hydration ring: one research stat matched to what this person has had today (lib/benefits.ts).
// It pulses until that stat has been read, and starts again when their intake brings up a new one.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Moji } from "@/components/tallymoji";
import { Button, haptic, IconButton, useModalFocus } from "@/components/ui";
import { comparePatterns, EMPTY_MEMORY, mergeHealthDays, MIN_NIGHTS, remember, whyStat, type BenefitContext, type BodyData, type WhyMemory, type WhyStat } from "@/lib/benefits";
import { track } from "@/lib/analytics";
import { fetchHealthDays, fetchOverview } from "@/lib/tally";
import { useCachedState } from "@/lib/view-cache";

const COMPARE_DAYS = 60;

async function loadBody(today: string): Promise<BodyData | null> {
  const nights = mergeHealthDays(await fetchHealthDays(COMPARE_DAYS));
  if (!nights.length) return null;
  const lastNight = nights.find((n) => n.local_day === today) ?? null;
  // The longer history is only worth loading once there could be enough nights to compare.
  const patterns = nights.length >= MIN_NIGHTS * 2 ? comparePatterns(nights, (await fetchOverview(COMPARE_DAYS + 1)).daily) : [];
  return { lastNight, patterns };
}

// ---------------------------------------------------------------- what's been shown and read (this device)
const STORE = "fathom.why", CHANGED = "fathom:why";
const fallback = new Map<string, string>(); // when storage is off
const readRaw = (store: string) => { try { return localStorage.getItem(store) ?? fallback.get(store) ?? ""; } catch { return fallback.get(store) ?? ""; } };
function parse(raw: string): WhyMemory {
  try { const m = JSON.parse(raw) as WhyMemory; return m.picks && m.seen && Array.isArray(m.read) ? m : EMPTY_MEMORY; } catch { return EMPTY_MEMORY; }
}
function save(store: string, today: string, stat: WhyStat, opened: boolean) {
  const raw = JSON.stringify(remember(parse(readRaw(store)), today, stat, opened));
  fallback.set(store, raw);
  try { localStorage.setItem(store, raw); } catch { /* storage disabled */ }
  window.dispatchEvent(new Event(CHANGED));
}
const subscribe = (f: () => void) => {
  window.addEventListener(CHANGED, f); window.addEventListener("storage", f);
  return () => { window.removeEventListener(CHANGED, f); window.removeEventListener("storage", f); };
};

export function WhyBubble({ className, ...ctx }: Omit<BenefitContext, "body"> & { className?: string }) {
  const [body, setBody] = useCachedState<BodyData | null>("home.body", null);
  // Today's fact isn't settled until we know whether there's sleep and recovery to go on.
  const [ready, setReady] = useState(false);
  const { today } = ctx;
  useEffect(() => {
    let alive = true;
    // Without a wearable, or offline, it falls back to the research alone.
    loadBody(today).then((b) => { if (alive) setBody(b); }).catch(() => {}).finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [today, setBody]);
  return <WhyBubbleView ctx={{ ...ctx, body }} ready={ready} className={className} />;
}

export function WhyBubbleView({ ctx, ready = true, store = STORE, className = "" }: { ctx: BenefitContext; ready?: boolean; store?: string; className?: string }) {
  const raw = useSyncExternalStore(subscribe, () => readRaw(store), () => "");
  const memory = useMemo(() => parse(raw), [raw]);
  const { today } = ctx;
  const stat = whyStat(ctx, memory);
  const sameDay = memory.day === today;
  const unread = !(sameDay && memory.read.includes(stat.key));
  const noted = sameDay && memory.picks[stat.slot] === stat.key;
  // Once it's on screen it's today's fact for this step, and it goes to the back of the line. A tab still open on
  // yesterday leaves a newer day's notes alone, or the two would keep overwriting each other.
  const stale = memory.day > today;
  useEffect(() => {
    if (ready && !noted && !stale) save(store, today, stat, false);
  }, [ready, noted, stale, store, today, stat]);
  // The pop-up keeps the stat it opened with. If a refresh brings a new one meanwhile, the bubble pulses for it after.
  const [shown, setShown] = useState<WhyStat | null>(null);
  const open = () => { haptic(8); save(store, today, stat, true); setShown(stat); track("benefits_opened"); };
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={open} aria-label={`${unread ? "New: " : ""}why it matters. ${stat.stat}, ${stat.title}`}
        className={`h-16 w-16 rounded-full transition active:scale-95 ${className}`}>
        {unread && <span aria-hidden className="why-ripple absolute inset-0 rounded-full bg-hydro" />}
        <span aria-hidden className={`absolute inset-0 flex flex-col items-center justify-center rounded-full border transition-colors duration-500 ${unread
          ? "why-swell border-white/60 bg-hydro text-white shadow-[0_6px_18px_rgba(58,127,179,0.38)]"
          : "border-line bg-surface-2 text-ink-2"}`}>
          <motion.span key={stat.key} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 22 }} className="flex flex-col items-center">
            <Moji name={stat.moji} size={22} className={unread ? "brightness-0 invert" : ""} />
            <span className={`num mt-0.5 whitespace-nowrap font-bold leading-none ${stat.stat.length > 8 ? "text-[12px]" : "text-[14px]"}`}>{stat.stat}</span>
          </motion.span>
        </span>
      </button>
      <WhyPopup stat={shown} onClose={() => setShown(null)} />
    </>
  );
}

const noSubscribe = () => () => {};

/** A small card over Home, growing out of the bubble. */
function WhyPopup({ stat, onClose }: { stat: WhyStat | null; onClose: () => void }) {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(!!stat, panel, onClose);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {stat && (
        <div key="why" className="fixed inset-0 z-50 flex items-center justify-center px-6 py-[max(env(safe-area-inset-top),24px)]" role="dialog" aria-modal aria-labelledby={titleId}>
          <motion.div className="absolute inset-0 bg-[#23263a]/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={panel} tabIndex={-1} style={{ transformOrigin: "85% 0%" }}
            className="relative max-h-full w-full max-w-[340px] overflow-y-auto overscroll-contain rounded-[28px] bg-white p-5 text-ink shadow-[0_20px_60px_rgba(35,38,58,0.28)] outline-none"
            initial={{ opacity: 0, scale: 0.7, y: -40 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.85, y: -20 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}>
            <div className="flex items-center justify-between gap-3">
              <p className="caps text-[0.75rem] text-hydro">{stat.now}</p>
              <span className="-mr-1 -mt-1"><IconButton name="close" label="Close" onClick={onClose} /></span>
            </div>
            <div id={titleId}>
              <p className="mt-1 flex items-center gap-2.5">
                <Moji name={stat.moji} size={36} className="shrink-0" />
                <span className="num whitespace-nowrap text-[48px] font-bold leading-none text-hydro">{stat.stat}</span>
              </p>
              <p className="mt-2 text-pretty text-[1.0625rem] font-semibold leading-snug">{stat.title}</p>
            </div>
            <p className="mt-3 text-pretty text-[0.9375rem] font-medium leading-snug">{stat.lead}</p>
            <p className="mt-2 text-pretty text-[0.875rem] leading-snug text-ink-2">{stat.body}</p>
            <p className="mt-3 text-pretty text-[0.75rem] leading-snug text-ink-3">
              {stat.caveat}{stat.sources.length > 0 && " Group results, not a prediction or medical advice."}
            </p>
            {stat.sources.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-4">{stat.sources.map((s) => (
                <a key={s.href} href={s.href} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center text-[0.75rem] font-semibold text-hydro underline decoration-hydro/30 underline-offset-2">{s.label}</a>
              ))}</p>
            )}
            {stat.next && <p className="mt-3 rounded-2xl bg-hydro/10 px-3.5 py-2.5 text-center text-pretty text-[0.8125rem] font-semibold leading-snug text-hydro">{stat.next}</p>}
            <Button variant="hydro" size="lg" className="mt-4 w-full" onClick={onClose}>Got it</Button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
