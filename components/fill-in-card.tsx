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

  // 0110: a freeze covering yesterday is the moment to explain it, so it outranks the plain fill-in prompt.
  const frozen = trackedBefore && !!overview.frozen_days?.includes(yDate);
  const day = frozen ? "yesterday" : todayLow ? "today" : yesterdayLow ? "yesterday" : null;
  const key = day ? `${overview.today}:${frozen ? "frozen" : day}` : "";
  const banked = overview.freezes_banked ?? 0;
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
    <div className="relative mt-3 rounded-[20px] border border-line bg-surface p-4">
      <button type="button" aria-label="Dismiss" onClick={dismiss}
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
      <div className="flex items-start gap-3 pr-6">
        <Moji name={frozen ? "shield" : "sparkle"} size={32} />
        {frozen ? (
          <div>
            <p className="text-[0.9375rem] font-semibold">{overview.current_streak >= 1 ? `A freeze saved your ${overview.current_streak}-day streak` : "A freeze covered yesterday"}</p>
            <p className="mt-0.5 text-[0.875rem] text-ink-2">{y && y.oz > 0 ? `Yesterday ended at ${Math.round(y.oz)} of ${Math.round(y.goal)} oz` : "Nothing was logged yesterday"}, so one of your saved freezes covered it. {banked ? `${banked} left.` : "That was your last one."}</p>
          </div>
        ) : (
          <div>
            <p className="text-[0.9375rem] font-semibold">{title}</p>
            <p className="mt-0.5 text-[0.875rem] text-ink-2">Forgot to track? Tell the coach roughly what you drank and it&apos;ll fill in the logs for you.</p>
          </div>
        )}
      </div>
      <Link href={`/coach?fill=${day}`} className="mt-3 flex h-11 items-center justify-center rounded-full bg-hydro text-[0.9375rem] font-semibold text-white">
        Fill in {day}
      </Link>
      {frozen && <button type="button" onClick={dismiss} className="mt-1 flex h-10 w-full items-center justify-center text-[0.9375rem] font-semibold text-ink-2">Got it</button>}
    </div>
    </motion.div>
      )}
    </AnimatePresence>
  );
}
