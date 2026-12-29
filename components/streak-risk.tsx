"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Moji } from "@/components/tallymoji";
import { Button, Icon } from "@/components/ui";
import { fmtOz } from "@/lib/tally";

const KEY = "fathom_streak_risk_dismissed";
/**
 * Kidneys clear only ~0.8-1.0 L an hour, so a late "drink X" nudge is capped at one normal drink:
 * the gap must fit in one bottle and be at most 24 oz (same rule as the evening push, issue 0078).
 */
const MAX_NUDGE_OZ = 24;

export type StreakRisk = { atRisk: boolean; left: number; safe: boolean };

/**
 * Streak at risk: goal not met yet and the day is closing (pace window over, within 3 h of bed time, or past 6 PM).
 * `safe` is false when closing the gap before midnight would mean drinking a lot fast; then we don't ask for it.
 */
export function streakRisk({ streak, todayOz, goal, quickOz, paceState, bedMinute, now }: {
  streak: number; todayOz: number; goal: number; quickOz: number; paceState: string; bedMinute: number; now: Date;
}): StreakRisk {
  const left = Math.max(0, goal - todayOz);
  const mins = now.getHours() * 60 + now.getMinutes();
  // Bed time can be after midnight (e.g. 1 AM = 60); measure minutes until it from now.
  const untilBed = (bedMinute - mins + 1440) % 1440;
  const closing = paceState === "after-window" || untilBed <= 180 || mins >= 18 * 60;
  const atRisk = streak > 0 && left > 0 && closing;
  const safe = left <= Math.min(quickOz, MAX_NUDGE_OZ);
  return { atRisk, left, safe };
}

export function streakRiskDismissed(today: string) {
  try { return localStorage.getItem(KEY) === today; } catch { return false; }
}

export function StreakRiskBanner({ risk, streak, banked = 0, todayOz, quickOz, today, busy, onLog, onDismiss }: {
  risk: StreakRisk; streak: number; banked?: number; todayOz: number; quickOz: number; today: string; busy: boolean;
  onLog: () => void; onDismiss: () => void;
}) {
  const [dismissed, setDismissed] = useState(() => streakRiskDismissed(today));
  // "Streak safe" flash: only when the banner was on screen and the goal then got hit.
  const wasShown = useRef(false);
  // The streak the banner was protecting; the overview counts today once the goal is hit.
  const kept = useRef(streak);
  const [celebrate, setCelebrate] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const visible = risk.atRisk && !dismissed;

  useEffect(() => {
    if (visible) { wasShown.current = true; kept.current = streak; return; }
    if (wasShown.current && risk.left <= 0 && !done) {
      wasShown.current = false;
      setCelebrate(kept.current + 1);
      const t = setTimeout(() => { setCelebrate(null); setDone(true); }, 4000);
      return () => clearTimeout(t);
    }
  }, [visible, risk.left, done, streak]);

  const after = todayOz + quickOz;
  const show = visible || celebrate !== null;

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div key="streak-risk" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0, transition: { height: { duration: 0.32, ease: [0.32, 0.72, 0, 1] }, opacity: { duration: 0.18 } } }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }} className="overflow-hidden">
          {celebrate !== null ? (
            <div className="mt-4 flex items-center gap-3 rounded-[20px] border border-good/30 bg-[linear-gradient(135deg,rgba(255,255,255,0.85),rgba(214,240,226,0.8))] p-4 shadow-[0_6px_24px_rgba(47,158,106,0.14)] backdrop-blur-xl" role="status">
              <Moji name="check" size={32} />
              <p className="text-[0.9375rem] font-semibold">Streak safe · {celebrate} days</p>
            </div>
          ) : (
            <div className="relative mt-4 rounded-[20px] border border-warn/35 bg-[linear-gradient(135deg,rgba(255,255,255,0.85),rgba(252,236,214,0.8))] p-4 shadow-[0_6px_24px_rgba(245,165,36,0.16)] backdrop-blur-xl">
              <button type="button" aria-label="Dismiss" onClick={() => { try { localStorage.setItem(KEY, today); } catch { /* storage disabled */ } setDismissed(true); onDismiss(); }}
                className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
              <div className="flex items-start gap-3 pr-6">
                <Moji name="flame" size={32} />
                <div className="min-w-0">
                  <p className="text-[0.9375rem] font-semibold">Keep your {streak}-day streak</p>
                  {risk.safe ? (
                    <p className="mt-0.5 text-[0.875rem] text-ink-2">
                      {fmtOz(risk.left)} oz to go before midnight. One {fmtOz(quickOz)} oz bottle {quickOz >= risk.left ? "does it" : `gets you to ${fmtOz(after)}`}.
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[0.875rem] text-ink-2">
                      Log what you&apos;ve had today. If you&apos;re short, tomorrow&apos;s a fresh start.
                    </p>
                  )}
                </div>
              </div>
              {risk.safe && (
                <Button variant="hydro" className="mt-3 w-full" loading={busy} onClick={onLog}>
                  <Icon name="bottle" size={16} /> +{fmtOz(quickOz)} oz
                </Button>
              )}
              {/* 0110: the freeze is a backstop, not a free pass, so it follows the CTA. */}
              {banked >= 1 && <p className="mt-2 text-[0.8125rem] text-ink-3">You have {banked} {banked === 1 ? "freeze" : "freezes"} saved if today slips.</p>}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
