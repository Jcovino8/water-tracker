"use client";

// Day-2 hook (0171a): at the end of a first-week day, say when tomorrow starts. Times only, never oz:
// tomorrow's goal adapts (workouts, sleep, heat), so a number shown tonight could be wrong by morning.

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Moji } from "@/components/tallymoji";
import { browserSupabase as sb } from "@/lib/supabase-browser";

/** Active tag or any past bottle tap, the same check as the first-week checklist. Fails soft to "no tag". */
export async function hasTag(userId: string): Promise<boolean> {
  const ok = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    try { const { count, error } = await q; return !error && (count ?? 0) > 0; } catch { return false; }
  };
  const [tags, taps] = await Promise.all([
    ok(sb.from("nfc_tags").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_active", true)),
    ok(sb.from("water_entries").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("source", "nfc")),
  ]);
  return tags || taps;
}

export function TomorrowCard({ show, userId, wake, firstCheckpoint, goalMet, earlyDays }: {
  show: boolean; userId: string | null; wake: string; firstCheckpoint: string; goalMet: boolean; earlyDays: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [tag, setTag] = useState<boolean | null>(null);
  useEffect(() => {
    if (!show || !earlyDays || !userId) return;
    let alive = true;
    hasTag(userId).then((v) => { if (alive) setTag(v); });
    return () => { alive = false; };
  }, [show, earlyDays, userId]);

  if (!show) return null;
  const line1 = `${goalMet ? `Your day starts at ${wake}.` : `Fresh start at ${wake}.`} First checkpoint by ${firstCheckpoint}.`;
  const line2 = earlyDays && tag !== null ? (tag ? "Tap your bottle when you wake up." : "Log your first drink when you wake up.") : null;
  return (
    <motion.section aria-label={`Tomorrow. ${line1}`} className="mt-4 rounded-[20px] border border-line bg-surface p-4"
      initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
      <div className="flex items-start gap-3">
        <Moji name="sun" size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold leading-snug">Tomorrow</p>
          <p className="mt-0.5 text-pretty text-[0.875rem] text-ink-2">
            {goalMet ? "Your day starts at " : "Fresh start at "}<span className="whitespace-nowrap">{wake}.</span>
            {" First checkpoint by "}<span className="whitespace-nowrap">{firstCheckpoint}.</span>
          </p>
          {line2 && <p className="mt-1 text-pretty text-[0.875rem] text-ink-2">{line2}</p>}
        </div>
      </div>
    </motion.section>
  );
}
