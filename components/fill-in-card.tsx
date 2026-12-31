"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Moji } from "@/components/tallymoji";
import { Icon } from "@/components/ui";
import type { Overview } from "@/lib/tally";

const KEY = "tally_fillin_dismissed";
/** Below this share of the goal (or of the pace so far, for today) a day looks under-tracked. */
const LOW = 0.35;

/**
 * Shows when today or yesterday looks like the user stopped tracking, and offers to let the coach
 * fill it in from a quick plain-English summary.
 */
export function FillInCard({ overview, todayOz, expectedOz, firstDay, show: allowed = true, onEligible }: { overview: Overview; todayOz: number; expectedOz: number; firstDay: string | null; show?: boolean; onEligible?: (v: boolean) => void }) {
  // Rendered only after the home page's client-side data load, so localStorage is available.
  const [dismissed, setDismissed] = useState<string | null>(() => (typeof window === "undefined" ? null : localStorage.getItem(KEY)));

  const yDate = new Date(Date.parse(overview.today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  const y = overview.daily.find((d) => d.date === yDate);
  const trackedBefore = !!firstDay && firstDay < yDate; // brand-new users get a pass on yesterday
  const yesterdayLow = trackedBefore && !!y && y.oz < y.goal * LOW;
  // Only once there's real pace to compare against, and never on the signup day (nothing to forget yet).
  // Not before 2 pm: a quiet morning is normal, so the "today" prompt waits for the afternoon.
  const todayLow = new Date().getHours() >= 14 && !!firstDay && firstDay < overview.today && expectedOz >= 32 && todayOz < expectedOz * LOW;

  const day = todayLow ? "today" : yesterdayLow ? "yesterday" : null;
  const key = day ? `${overview.today}:${day}` : "";
  const dismiss = () => { localStorage.setItem(KEY, key); setDismissed(key); };
  const eligible = !!day && dismissed !== key;
  useEffect(() => { onEligible?.(eligible); }, [eligible, onEligible]);
  const show = eligible && allowed;
  const oz = Math.round(day === "today" ? todayOz : (y?.oz ?? 0));
  const title = oz === 0 ? `Nothing logged ${day}` : `Only ${oz} oz logged ${day}`;

  // Collapse height + fade together so the content below glides up instead of jumping.
  return (
    <AnimatePresence initial={false}>
      {show && (
    <motion.div key={key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0, transition: { height: { duration: 0.32, ease: [0.32, 0.72, 0, 1] }, opacity: { duration: 0.18 } } }}
      transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }} className="overflow-hidden">
    {/* One line, so it doesn't push the ring down. Fathom explains the rest when it opens. */}
    <div className="mt-3 flex items-center gap-2.5 rounded-[18px] border border-line bg-surface py-1 pl-3.5 pr-1">
      <Moji name="sparkle" size={20} className="shrink-0" />
      <p className="min-w-0 flex-1 text-[0.875rem] font-medium leading-snug">{title}</p>
      <Link href={`/coach?fill=${day}`} aria-label={`Fill in ${day}. Tell Fathom roughly what you drank`} className="flex min-h-11 shrink-0 items-center px-2 text-[0.875rem] font-semibold text-hydro">Fill in</Link>
      <button type="button" aria-label="Dismiss" onClick={dismiss} className="-ml-2 grid h-11 w-9 shrink-0 place-items-center text-ink-3"><Icon name="close" size={15} /></button>
    </div>
    </motion.div>
      )}
    </AnimatePresence>
  );
}
