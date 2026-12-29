"use client";

// Streak details (0157): the streak, best run, the last 14 days and the streak-freeze bank, so the safety net
// is visible before you need it. Opened from the Home Streak tile. No amounts (compliance 0078/0123).
import { useEffect, useState } from "react";
import { fetchOverview, type DayTotal, type Overview } from "@/lib/tally";
import { Icon, Sheet } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

const DAY = 864e5;
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(`${d}T12:00:00Z`);

export function StreakSheet({ open, onClose, overview }: { open: boolean; onClose: () => void; overview: Overview }) {
  // Home loads 7 days; the grid needs 14, fetched once on first open. Until then (or on error) older dots stay empty.
  const [days14, setDays14] = useState<DayTotal[] | null>(null);
  useEffect(() => {
    if (!open || days14) return;
    let live = true;
    fetchOverview(14).then((o) => { if (live) setDays14(o.daily); }).catch(() => {});
    return () => { live = false; };
  }, [open, days14]);

  const n = overview.current_streak;
  const best = overview.best_streak;
  const banked = Math.min(2, overview.freezes_banked ?? 0);
  const frozen = new Set(overview.frozen_days ?? []);
  const byDate = new Map((days14 ?? overview.daily).map((d) => [d.date, d]));
  const spoken = { goal: "goal hit", freeze: "streak freeze", missed: "missed", today: "today, in progress", none: "before you started", unknown: "loading" } as const;
  const start = at(overview.today) - 13 * DAY;
  const cells = Array.from({ length: 14 }, (_, i) => {
    const date = ymd(start + i * DAY);
    const d = byDate.get(date);
    const kind = date === overview.today ? (d && d.oz >= d.goal && d.oz > 0 ? "goal" : "today")
      : !overview.first_day || date < overview.first_day ? "none"
      : frozen.has(date) ? "freeze"
      : !d ? "unknown"
      : d.oz > 0 && d.oz >= d.goal ? "goal" : "missed";
    return { date, kind: kind as keyof typeof spoken };
  });
  const label = (date: string) => new Date(at(date)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const toNext = 7 - (n % 7);

  return (
    <Sheet open={open} onClose={onClose} title="Streak">
      <div className="pb-2">
        <div className="flex flex-col items-center text-center">
          <Moji name="flame" size={56} gray={!n} />
          <p className="num mt-2 text-[56px] font-bold leading-none">{n}<span className="ml-1.5 text-[1.125rem] font-semibold text-ink-3">{n === 1 ? "day" : "days"}</span></p>
          <p className="mt-1.5 text-[0.9375rem] text-ink-2">{n ? "Goal hit in a row" : "Hit today's goal to start one"}</p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Mini label="Best" value={`${best} ${best === 1 ? "day" : "days"}`} />
          <Mini label="Goal days" value={`${overview.goal_days}`} />
        </div>

        <p className="caps mt-6 text-[0.6875rem] text-ink-3">Last 14 days</p>
        <div className="mt-2 grid grid-cols-7 justify-items-center gap-y-2.5">
          {cells.slice(0, 7).map((c) => <span key={`h${c.date}`} aria-hidden className="text-[0.6875rem] font-semibold text-ink-3">{new Date(at(c.date)).toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" })}</span>)}
          {cells.map((c) => (
            <span key={c.date} role="img" aria-label={`${label(c.date)}, ${spoken[c.kind]}`} className="grid size-[min(28px,9vw)] min-h-6 min-w-6 place-items-center">
              {c.kind === "goal" ? <span className="grid size-full place-items-center rounded-full bg-hydro text-white"><Icon name="check" size={14} stroke={3} /></span>
                : c.kind === "freeze" ? <Moji name="shield" size={20} />
                : c.kind === "missed" ? <span className="size-full rounded-full ring-2 ring-inset ring-ink/20" />
                : c.kind === "today" ? <span className="size-full rounded-full border-2 border-dashed border-hydro/60" />
                : c.kind === "unknown" ? <span className="size-full rounded-full bg-ink/5" />
                : null}
            </span>
          ))}
        </div>
        <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[0.75rem] text-ink-3">
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-hydro" />Goal hit</span>
          <span className="flex items-center gap-1"><Moji name="shield" size={12} />Freeze</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-full ring-[1.5px] ring-inset ring-ink/25" />Missed</span>
        </p>

        <div className="mt-5 rounded-[20px] border border-line bg-surface p-4">
          <div className="flex items-center gap-3">
            <span className="flex shrink-0 gap-1" aria-hidden>
              {[0, 1].map((i) => <span key={i} className={i < banked ? "" : "opacity-25 grayscale"}><Moji name="shield" size={32} /></span>)}
            </span>
            <p className="text-[0.9375rem] font-semibold">{banked} of 2 freezes saved</p>
          </div>
          <p className="mt-2.5 text-[0.8125rem] text-ink-2">{banked < 2 ? `Every 7 goal days earns one. ${toNext} more to your next.` : "You're fully stocked. A freeze covers one missed day automatically."}</p>
          <p className="mt-1.5 text-[0.8125rem] text-ink-3">A freeze keeps your streak going but doesn&apos;t count as a goal day.</p>
        </div>
      </div>
    </Sheet>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div role="text" aria-label={`${label}, ${value}`} className="rounded-[16px] border border-line bg-surface/80 px-3 py-2.5 text-center backdrop-blur-xl">
      <p aria-hidden className="caps text-[0.625rem] text-ink-3">{label}</p>
      <p aria-hidden className="num mt-0.5 text-[20px] font-bold leading-none">{value}</p>
    </div>
  );
}

/** True once when this account's bank grew since its last look on this device (never on its first look).
 * Keyed per user like tally_level_seen, so switching accounts can't fire it (0166). Records the new value. */
export function freezeEarnedSinceLastSeen(banked: number, userId: string): boolean {
  try {
    const key = `fathom:freezes:seen:${userId}`;
    const prev = window.localStorage.getItem(key);
    window.localStorage.setItem(key, String(banked));
    return prev != null && banked > Number(prev);
  } catch { return false; }
}
