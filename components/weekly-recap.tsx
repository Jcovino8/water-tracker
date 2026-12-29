"use client";

import { useEffect, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { shareWeek } from "@/components/share-card";
import { fetchOverview, fmtOz, type DayTotal, type Overview } from "@/lib/tally";

const DAY = 864e5;
const toMs = (d: string) => Date.parse(d + "T12:00:00Z");
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmtShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" });
const keyFor = (weekStart: string) => `fathom:recap:${weekStart}`;

export type Recap = {
  weekStart: string; label: string; days: DayTotal[];
  hits: number; avgOz: number; drinksPerDay: number | null; streak: number; compare: string | null;
};

/** Last Mon–Sun from the overview (0058). Null when there's nothing honest to show. */
export function buildRecap(o: Overview): Recap | null {
  const today = toMs(o.today);
  const dow = (new Date(today).getUTCDay() + 6) % 7; // Mon = 0
  if (dow > 2) return null; // Monday through Wednesday only
  if (!o.first_day || (today - toMs(o.first_day)) / DAY < 3) return null;
  const byDate = new Map(o.daily.map((d) => [d.date, d]));
  const span = (startMs: number) => Array.from({ length: 7 }, (_, i) => {
    const date = toDate(startMs + i * DAY);
    return byDate.get(date) ?? { date, oz: 0, logs: 0, goal: o.goal_oz };
  });
  const lastMon = today - (dow + 7) * DAY;
  const days = span(lastMon), prior = span(lastMon - 7 * DAY);
  // A partial first week would count pre-signup days as missed and dilute the average (0117a): wait for a full week.
  if (o.first_day > days[0].date) return null;
  const logged = (w: DayTotal[]) => w.filter((d) => d.oz > 0).length;
  const hitsOf = (w: DayTotal[]) => w.filter((d) => d.goal > 0 && d.oz >= d.goal).length;
  if (logged(days) === 0) return null;
  const hits = hitsOf(days);
  // "Logs a day" replaced "best day" (0112): every goal day tied at 100%, so it ranked nothing. Counts entries on logged days.
  const loggedDays = days.filter((d) => d.oz > 0);
  const entries = loggedDays.reduce((s, d) => s + (d.logs ?? 0), 0);
  let compare: string | null = null;
  if (logged(prior) >= 3) {
    const diff = hits - hitsOf(prior);
    compare = diff > 0 ? `${diff} more ${diff === 1 ? "day" : "days"} on goal than the week before` : diff === 0 ? "Same as the week before" : null;
  }
  const weekStart = days[0].date;
  return {
    weekStart, days, hits, compare, streak: o.current_streak,
    label: `${fmtShort(weekStart)} – ${fmtShort(days[6].date)}`,
    avgOz: Math.round(days.reduce((s, d) => s + d.oz, 0) / 7),
    drinksPerDay: entries > 0 ? Math.round((entries / loggedDays.length) * 10) / 10 : null,
  };
}

/** "Last week" card on Home, Monday–Wednesday, dismissable per week. Renders nothing while loading or without data. */
export function WeeklyRecap({ today, name, show = true, onEligible }: { today: string; name: string; show?: boolean; onEligible?: (v: boolean) => void }) {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dow = (new Date(toMs(today)).getUTCDay() + 6) % 7;
    if (dow > 2) return;
    let live = true;
    // Enough days to cover the week before last, for the comparison line.
    fetchOverview(dow + 15).then((o) => {
      const r = buildRecap(o);
      let dismissed = false;
      try { dismissed = !!r && !!localStorage.getItem(keyFor(r.weekStart)); } catch { /* storage disabled */ }
      if (live) setRecap(dismissed ? null : r);
    }).catch(() => { /* fail soft: no card */ });
    return () => { live = false; };
  }, [today]);

  const visible = !!recap && !gone;
  useEffect(() => { onEligible?.(visible); }, [visible, onEligible]);

  if (!visible || !show) return null;

  function dismiss() {
    try { localStorage.setItem(keyFor(recap!.weekStart), "1"); } catch { /* storage disabled */ }
    setGone(true);
  }

  async function share() {
    setBusy(true);
    await shareWeek({ days: recap!.days, label: recap!.label, streak: recap!.streak, name });
    setBusy(false);
  }

  const stats = [
    { v: `${fmtOz(recap.avgOz)} oz`, l: "daily average" },
    ...(recap.drinksPerDay != null ? [{ v: recap.drinksPerDay.toFixed(1), l: "logs a day" }] : []),
    { v: String(recap.streak), l: "day streak" },
  ];
  return (
    <section className="mt-4 rounded-[20px] border border-line bg-surface p-4" aria-label="Last week">
      <div className="flex items-center gap-2">
        <p className="text-[0.9375rem] font-semibold">Last week</p>
        <span className="text-[0.8125rem] text-ink-3">{recap.label}</span>
        <button type="button" aria-label="Dismiss last week recap" onClick={dismiss}
          className="-mr-3 -my-1.5 ml-auto grid h-11 w-11 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
      </div>
      <div className="mt-1 flex items-end gap-2">
        <span className="num text-[52px] font-bold leading-none">{recap.hits}/7</span>
        <span className="mb-1.5 text-[0.875rem] text-ink-2">days on goal</span>
      </div>
      <div className="mt-3 flex gap-1.5" aria-hidden>
        {recap.days.map((d) => (
          <span key={d.date} className={`h-1.5 flex-1 rounded-full ${d.goal > 0 && d.oz >= d.goal ? "bg-good" : d.oz > 0 ? "bg-hydro/40" : "bg-surface-3"}`} />
        ))}
      </div>
      <dl className={`mt-4 grid gap-2 ${stats.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {stats.map((s) => (
          <div key={s.l} className="rounded-[14px] bg-surface-2 px-3 py-2.5">
            <dt className="sr-only">{s.l}</dt>
            <dd className="num text-[20px] font-bold leading-tight">{s.v}</dd>
            <dd aria-hidden className="text-[0.75rem] text-ink-3">{s.l}</dd>
          </div>
        ))}
      </dl>
      {recap.compare && <p className="mt-3 text-[0.8125rem] text-ink-2">{recap.compare}</p>}
      <Button variant="secondary" size="sm" className="mt-3 w-full" loading={busy} onClick={share}>
        <Icon name="share" size={16} /> Share
      </Button>
    </section>
  );
}
