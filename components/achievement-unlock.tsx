"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Achievement } from "@/lib/tally";
import { Badge } from "@/components/achievement-badge";
import { Burst } from "@/components/onboarding/fx";
import { Button, Sheet } from "@/components/ui";
import { celebrateAchievement } from "@/lib/celebrate";
import { holdTour, isTourOpen } from "@/components/app-tour";

const REDEFINED = ["above@0105"];
const key = (userId: string) => `fathom_ach_seen_${userId}`;
function readSeen(userId: string): Set<string> | null {
  try { const raw = localStorage.getItem(key(userId)); return raw ? new Set(JSON.parse(raw) as string[]) : null; } catch { return null; }
}
function writeSeen(userId: string, keys: string[]) {
  try { localStorage.setItem(key(userId), JSON.stringify(keys)); } catch { /* private mode: no moment, no harm */ }
}

/**
 * Achievement unlock moment (0046). The first run on a device seeds the seen set silently, so history
 * doesn't flood in. After that, newly unlocked achievements get one sheet (the biggest, "and n more").
 * Timing goes through lib/celebrate, so the sheet waits for a goal-hit burst from the same log (0111).
 */
export function AchievementUnlock({ userId, list, level }: { userId: string; list: Achievement[] | null; level: number | null }) {
  const [shown, setShown] = useState<{ a: Achievement; more: number } | null>(null);
  const still = useReducedMotion();

  useEffect(() => {
    if (!list || !userId) return;
    const unlocked = list.filter((a) => a.unlocked).map((a) => a.key);
    const seen = readSeen(userId);
    // Keys whose meaning changed (0105: "above" is now 5 goal days). Their current state is absorbed once, silently,
    // so a redefinition never looks like a fresh unlock.
    const marks = REDEFINED.filter((m) => !seen?.has(m));
    if (!seen) { writeSeen(userId, [...unlocked, ...REDEFINED]); return; }
    if (marks.length) {
      marks.forEach((m) => { const k = m.split("@")[0]; if (unlocked.includes(k)) seen.add(k); seen.add(m); });
      writeSeen(userId, [...seen]);
    }
    const fresh = list.filter((a) => a.unlocked && !seen.has(a.key)).sort((x, y) => y.points - x.points);
    if (!fresh.length) return;
    // The automatic tour waits for this moment (0138): a first log unlocks First Sip, and the tour comes after it.
    // A first log made inside the tour (0192) must not close it: the sheet is queued until the tour ends instead.
    if (!isTourOpen()) holdTour(true, "achievement");
    // The celebration queue (0111) holds the sheet until a goal burst from the same log has played.
    // Mark seen only when the sheet opens; an unmount before then cancels, and the next Today visit shows it (0124).
    let opened = false;
    const cancel = celebrateAchievement(() => {
      opened = true;
      writeSeen(userId, [...new Set([...(readSeen(userId) ?? seen), ...unlocked])]);
      setShown({ a: fresh[0], more: fresh.length - 1 });
    });
    return () => { cancel(); if (!opened) holdTour(false, "achievement"); };
  }, [list, userId]);
  useEffect(() => { if (!shown) holdTour(false, "achievement"); }, [shown]);
  useEffect(() => () => holdTour(false, "achievement"), []);

  const a = shown?.a;
  return (
    <Sheet open={!!shown} onClose={() => setShown(null)} title="Achievement unlocked">
      {a && (
        <div className="flex flex-col items-center pb-2 text-center">
          <div className="relative grid h-[140px] w-full place-items-center">
            {!still && <Burst count={28} spread={150} duration={1.2} colors={["#3a7fb3", "#7fc3a4", "#f5a524", "#9fd3ef"]} />}
            <motion.div initial={still ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18, duration: 0.4 }}>
              <Badge a={a} size={120} />
            </motion.div>
          </div>
          <p className="mt-3 text-[1.375rem] font-semibold leading-tight">{a.title}</p>
          <p className="mt-1 text-[0.9375rem] text-ink-2">{a.detail}</p>
          <p className="num mt-2 text-[15px] font-semibold text-hydro">+{a.points} pts{level ? ` · Level ${level}` : ""}</p>
          {shown.more > 0 && <p className="mt-1 text-[0.8125rem] text-ink-3">and {shown.more} more</p>}
          <Button size="lg" className="mt-5 w-full" onClick={() => setShown(null)}>Nice</Button>
          <Link href="/achievements" onClick={() => setShown(null)} className="mt-3 inline-flex h-11 items-center text-[0.9375rem] font-semibold text-hydro">See all</Link>
        </div>
      )}
    </Sheet>
  );
}
