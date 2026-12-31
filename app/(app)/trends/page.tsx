"use client";
import { useCachedState } from "@/lib/view-cache";
import { trendWindow, weekdayIndex } from "@/lib/trend-window";
import { AppHeader } from "@/components/inbox";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorText, fetchOverview, fmtDay, fmtGal, fmtOz, Overview, dailyAverageOz, type DayTotal } from "@/lib/tally";
import { ShareButton } from "@/components/share-card";
import { StreakSheet } from "@/components/streak-sheet";
import { PageLoader } from "@/components/fathom-logo";
import { Card, Dial, Icon, EmptyState, Label, Notice, SectionHeader, Segmented } from "@/components/ui";
import { Moji, MojiName } from "@/components/tallymoji";
import { useTourOpen } from "@/components/app-tour";
import { sampleHabits, sampleOverview } from "@/lib/tour-sample";
import { buildInsights, clock, fetchHabitProfile, HabitProfile } from "@/lib/habits";

type Range = "7" | "30" | "90";

export default function TrendsPage() {
  const [range, setRange] = useState<Range>("7");
  const [data, setData] = useCachedState<Record<string, Overview>>("trends.data", {});
  // 0153: the window before the current one, for the change pill. null = unavailable (no pill).
  const [prior, setPrior] = useCachedState<Record<string, DayTotal[] | null>>("trends.prior", {});
  const [error, setError] = useState("");
  const fresh = useRef(new Set<string>());
  const [streakOpen, setStreakOpen] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    // Cached data paints at once; each range still refreshes once per visit.
    if (fresh.current.has(range)) return;
    fresh.current.add(range);
    const n = Number(range);
    // One 2N request: the last N days drive the page, the N before them are the pill's baseline.
    fetchOverview(2 * n)
      .then((o) => {
        const w = trendWindow(o, range);
        setPrior((p) => ({ ...p, [range]: w.prior }));
        setData((d) => ({ ...d, [range]: w.data }));
      })
      .catch(() => fetchOverview(n)
        .then((o) => { setPrior((p) => ({ ...p, [range]: null })); setData((d) => ({ ...d, [range]: o })); })
        .catch((e) => setError(errorText(e))));
  }, [range, data, setData, setPrior]);

  // On an account's first day the app tour shows a labelled sample week, since there's nothing to point at yet. The whole day,
  // so logging a drink during the tour doesn't swap the page under it.
  const tourOn = useTourOpen();
  const real = data[range];
  const sample = tourOn && !!real && (!real.first_day || real.first_day === real.today);
  const o = useMemo(() => (sample ? sampleOverview(real) : real), [sample, real]);

  const [ownHabits, setHabits] = useCachedState<HabitProfile | null>("habits", null);
  const [habitsFailed, setHabitsFailed] = useState(false);
  useEffect(() => { fetchHabitProfile().then(setHabits).catch(() => setHabitsFailed(true)); }, [setHabits]);
  const habits = sample ? sampleHabits(real) : ownHabits;

  const stats = useMemo(() => {
    if (!o) return null;
    // Stats only cover days since the first log, so a new account's empty pre-signup days don't drag the numbers down.
    const since = o.first_day ? o.daily.filter((d) => d.date >= o.first_day!) : [];
    const days = since.length ? since : o.daily;
    // Days since the first log overall (not just in this window), so a short window like "This week" doesn't read as day 2.
    const tracked = o.first_day ? Math.round((Date.parse(`${o.today}T12:00:00Z`) - Date.parse(`${o.first_day}T12:00:00Z`)) / 864e5) + 1 : 0;
    const total = days.reduce((a, d) => a + d.oz, 0);
    const goalTotal = days.reduce((a, d) => a + (d.goal ?? o.goal_oz), 0);
    const logged = days.filter((d) => d.oz > 0);
    const hit = days.filter((d) => d.oz >= (d.goal ?? o.goal_oz)).length;
    const avg = dailyAverageOz(days, o.today); // completed days, plus today once it beats them (0147)
    const byWeekday = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
    // Weekday averages skip today, which is still in progress.
    days.filter((d) => d.date !== o.today).forEach((d) => { const w = new Date(`${d.date}T12:00:00`).getDay(); byWeekday[w].sum += d.oz; byWeekday[w].n += 1; });
    const wd = byWeekday.map((x, i) => ({ i, avg: x.n ? x.sum / x.n : 0 }));
    const strongest = [...wd].sort((a, b) => b.avg - a.avg)[0];
    const weakest = [...wd].filter((x) => byWeekday[x.i].n).sort((a, b) => a.avg - b.avg)[0];
    // 0153: change = capped goal progress (never rewards volume past the goal) vs the prior equal window, in points.
    // Completed days since first_day only; hidden when the prior window is sparse or the move is under 5 points.
    const progress = (ds: DayTotal[]) => {
      const done = ds.filter((d) => d.date !== o.today && !!o.first_day && d.date >= o.first_day);
      return { n: done.length, pct: done.length ? (done.reduce((a, d) => { const g = d.goal ?? o.goal_oz; return a + (g > 0 ? Math.min(d.oz, g) / g : 0); }, 0) / done.length) * 100 : 0 };
    };
    const before = sample ? null : prior[range];
    const cur = progress(o.daily), prev = before ? progress(before) : null;
    const pts = prev && cur.n && prev.n >= Math.ceil(o.daily.length / 2) ? Math.round(cur.pct - prev.pct) : 0;
    // Goal days count today only once it's hit, so mornings don't read as a miss (same as Today).
    const todayOpen = days.some((d) => d.date === o.today && d.oz < (d.goal ?? o.goal_oz));
    return { total, goalTotal, avg, hit, logged: logged.length, n: Math.max(1, days.length - (todayOpen ? 1 : 0)), nAll: days.length, tracked, strongest, weakest, change: Math.abs(pts) >= 5 ? pts : 0 };
  }, [o, prior, range, sample]);
  const vs = range === "7" ? "last week" : range === "30" ? "prior 30 days" : "prior 3 months";

  const names = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

  return (
    <div>
      <AppHeader title="Trends" subtitle="Hydration history" right={<ShareButton />} />
      {(!o || o.first_day) && <div data-tour="trends-chart">
        {sample && <p className="mt-3 rounded-full bg-hydro/10 px-4 py-1.5 text-center text-[0.8125rem] font-semibold text-hydro">Sample data. Yours fills in as you log.</p>}
        <Segmented label="Trend range" className="mt-3" value={range} onChange={(v) => { setRange(v); setHover(null); }} options={[{ value: "7", label: "This week" }, { value: "30", label: "1 month" }, { value: "90", label: "3 months" }]} />
      </div>}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}

      {!o || !stats ? (
        !error && <PageLoader />
      ) : !o.first_day ? (
        <div>
        <Card className="mt-5 glass-clear">
          <EmptyState moji="up" title="Your trends start with your first drink"
            body="Log today and you'll see your average, best day and streak here. After 3 days of logging, Fathom starts spotting patterns."
            action={<Link href="/manual-log" className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-5 text-[0.9375rem] font-semibold text-white">Log a drink</Link>} />
        </Card>
        </div>
      ) : (
        <>
          <div data-tour="trends-chart">
          <Card className="mt-5 p-5 glass-clear">
            <div className="flex items-end justify-between">
              <div>
                <Label>{hover != null ? fmtDay(o.daily[hover].date) : "Daily average"}</Label>
                <p className="num mt-1 text-[48px] font-bold leading-none">
                  {fmtOz(hover != null ? o.daily[hover].oz : stats.avg)}<span className="ml-1 text-[1.125rem] text-ink-3">oz</span>
                </p>
              </div>
              {hover == null && stats.change !== 0 && (
                <div className="flex flex-col items-end" role="text" aria-label={`Goal progress ${stats.change > 0 ? "up" : "down"} ${Math.abs(stats.change)} points versus ${vs}`}>
                  <span aria-hidden className={`num flex items-center gap-1.5 rounded-full py-1 pl-2 pr-2.5 text-[14px] font-semibold ${stats.change > 0 ? "bg-good/15 text-good" : "bg-warn/15 text-warn"}`}>
                    <Icon name={stats.change > 0 ? "arrow-up-right" : "arrow-down-right"} size={14} />{stats.change > 0 ? "+" : "\u2212"}{Math.abs(stats.change)} pts
                  </span>
                  <span aria-hidden className="mt-1 text-[0.6875rem] text-ink-3">vs {vs}</span>
                </div>
              )}
            </div>
            {range === "30" ? <MonthCalendar days={o.daily} goal={o.goal_oz} firstDay={o.first_day} hover={hover} onHover={setHover} /> : range === "90" ? <LineChart days={o.daily} goal={o.goal_oz} firstDay={o.first_day} today={o.today} /> : <BarChart days={range === "7" ? padWeek(o.daily, o.today) : o.daily} goal={o.goal_oz} firstDay={o.first_day} hover={hover} onHover={setHover} />}
          </Card>
          </div>

          <section data-tour="trends" className="mt-3 grid grid-cols-2 gap-3">
            <GoalDaysTile hit={stats.hit} n={stats.n} />
            <WaterTile total={stats.total} goal={stats.goalTotal} />
            <StreakTile current={o.current_streak} best={o.best_streak} onOpen={() => setStreakOpen(true)} />
          </section>

          <StreakSheet open={streakOpen} onClose={() => setStreakOpen(false)} overview={o} />

          <HabitSection p={habits} failed={habitsFailed} />

          <SectionHeader title="Insights" />
          <div data-tour="trends-insights">
          <Card className="divide-y divide-line glass-clear">
            {stats.tracked > 0 && stats.tracked < 3 ? (
              <Insight moji="sparkle" title={`Day ${stats.tracked} of tracking`} body="Insights appear after 3 days of logs." />
            ) : <Insight moji="calendar" title={stats.logged === stats.nAll ? (stats.nAll === 1 ? "You logged today" : "You logged every day") : `You logged on ${stats.logged} of ${stats.nAll} ${stats.nAll === 1 ? "day" : "days"}`}
              body={stats.logged === stats.nAll ? "Consistency is the whole game. Keep it going." : "Days with no logs drag your average down the most."} />}
            {stats.n >= 7 && stats.strongest.avg > 0 && (
              <Insight moji="trophy" title={`${names[stats.strongest.i]} are your strongest`} body={`You average ${fmtOz(stats.strongest.avg)} oz on ${names[stats.strongest.i]}.`} />
            )}
            {stats.n >= 7 && stats.weakest && stats.weakest.i !== stats.strongest.i && stats.weakest.avg < o.goal_oz && (
              <Insight moji="hourglass" title={`${names[stats.weakest.i]} need work`} body={`Only ${fmtOz(stats.weakest.avg)} oz on average. Set a reminder or keep your bottle in sight.`} />
            )}
            {!(stats.tracked > 0 && stats.tracked < 3) && <Insight moji="target" title={stats.avg >= o.goal_oz ? "Averaging above goal" : `${fmtOz(o.goal_oz - stats.avg)} oz short per day`}
              body={stats.avg >= o.goal_oz ? "Your daily average beats your goal. Consider raising it." : ((g) => `That's about ${g} extra ${g === 1 ? "glass" : "glasses"} a day to close the gap.`)(Math.max(1, Math.round((o.goal_oz - stats.avg) / 8)))} />}
            {/* Learned habits that neither the rhythm chart nor the rows above already show. */}
            {habits?.status === "ready" && stats.tracked >= 3 && buildInsights(habits).filter((i) => ["evening", "morning", "gap"].includes(i.key)).map((i) => <Insight key={i.key} moji={i.moji} title={i.title} body={i.body} />)}
          </Card>
          </div>
        </>
      )}
    </div>
  );
}

/** Goal days as a ring with one piece per day. Past a month the pieces would be slivers, so it becomes one arc. */
function GoalDaysTile({ hit, n }: { hit: number; n: number }) {
  const size = 104, stroke = 10, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pieces = n > 1 && n <= 31;
  const slot = c / n, gap = n <= 10 ? 5 : 2.5;
  const pct = Math.round((hit / n) * 100);
  return (
    <Card className="flex flex-col items-center p-4 glass-clear">
      <div className="relative grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`Goal hit on ${hit} of ${n} ${n === 1 ? "day" : "days"}, ${pct} percent`}>
        {pieces ? (
          <svg aria-hidden width={size} height={size} className="absolute inset-0 -rotate-90">
            {Array.from({ length: n }, (_, i) => (
              <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke={i < hit ? "var(--good)" : "rgba(35,38,58,0.12)"}
                strokeDasharray={`${slot - gap} ${c - slot + gap}`} strokeDashoffset={-(i * slot + gap / 2)} />
            ))}
          </svg>
        ) : <div aria-hidden className="absolute inset-0"><Dial value={hit / n} size={size} stroke={stroke} color="var(--good)" /></div>}
        <p aria-hidden className="num text-[32px] font-bold leading-none">{hit}<span className="text-[1rem] text-ink-3">/{n}</span></p>
      </div>
      <Label className="mt-auto pt-3">Goal days</Label>
      <p aria-hidden className="mt-0.5 text-[0.8125rem] text-ink-2">{pct}% on goal</p>
    </Card>
  );
}

/** Everything drunk in the range. The box fills like a glass, to the share of the range's goal. */
function WaterTile({ total, goal }: { total: number; goal: number }) {
  const share = goal > 0 ? Math.min(1, total / goal) : 0;
  const wave = "M0 8 Q25 0 50 8 T100 8 T150 8 T200 8 V16 H0 Z";
  return (
    <Card className="relative isolate flex min-h-[184px] flex-col overflow-hidden p-4 glass-clear">
      {total > 0 && (
        // Full stops just under the label, so the surface always shows and never runs through the text.
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 transition-[height] duration-700 ease-out" style={{ height: `${6 + share * 70}%` }}>
          <svg viewBox="0 0 200 16" preserveAspectRatio="none" className="water-drift absolute -top-2.5 left-0 h-2.5 w-[200%] opacity-25 [animation-direction:reverse] [animation-duration:11s]"><path d={wave} fill="var(--hydro)" /></svg>
          <svg viewBox="0 0 200 16" preserveAspectRatio="none" className="water-drift absolute -top-2 left-0 h-2 w-[200%] opacity-40"><path d={wave} fill="var(--hydro)" /></svg>
          <div className="h-full" style={{ background: "linear-gradient(to bottom, color-mix(in srgb, var(--hydro) 40%, transparent), color-mix(in srgb, var(--hydro) 62%, transparent))" }} />
        </div>
      )}
      <Label>Total water</Label>
      <p className="num mt-1.5 text-[40px] font-bold leading-none">{fmtGal(total)}<span className="ml-1 text-[1rem] text-ink-2">gal</span></p>
      <p className="mt-auto pt-3 text-[0.8125rem] font-medium leading-snug text-ink"><span className="num block text-[17px] font-bold">{fmtOz(total)} oz</span> of {fmtOz(goal)} oz goal</p>
    </Card>
  );
}

/** The current streak on its way to the best one. */
function StreakTile({ current, best, onOpen }: { current: number; best: number; onOpen: () => void }) {
  const top = Math.max(best, current), left = top - current;
  const unit = (n: number) => (n === 1 ? "day" : "days");
  const line = !top ? "Hit your goal today to start your first streak" : !current ? "Hit today's goal to start a new one"
    : left ? `${left} more ${unit(left)} to match your best` : "Your best streak yet. Keep it going";
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className="col-span-2 text-left transition active:scale-[0.98]"
      aria-label={`Streak, ${current} ${unit(current)}. Best, ${best} ${unit(best)}. ${line}. Open streak details`}>
      <Card className="p-4 glass-clear">
        <div className="flex items-center gap-3">
          <Moji name="flame" size={44} gray={!current} />
          <div className="min-w-0 flex-1">
            <Label>Streak</Label>
            <p className="num mt-1 text-[32px] font-bold leading-none">{current}<span className="ml-1 text-[1rem] text-ink-3">{unit(current)}</span></p>
          </div>
          <div className="self-end text-right">
            <Label>Best</Label>
            <p className="num mt-1 text-[22px] font-bold leading-none">{best}<span className="ml-1 text-[0.875rem] text-ink-3">{unit(best)}</span></p>
          </div>
          <Icon name="chevron" size={15} className="shrink-0 text-ink-3" />
        </div>
        {/* One piece per day while they're wide enough to count, then a plain bar. */}
        <div aria-hidden className="mt-3.5 flex h-2.5 gap-1">
          {top > 0 && top <= 21 ? Array.from({ length: top }, (_, i) => (
            <span key={i} className="h-full flex-1 rounded-full" style={{ background: i < current ? `color-mix(in srgb, #e8622c ${Math.round(((i + 1) / top) * 100)}%, #f2b33d)` : "rgba(35,38,58,0.12)" }} />
          )) : (
            <span className="h-full flex-1 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full" style={{ width: `${top ? (current / top) * 100 : 0}%`, background: "linear-gradient(to right, #f2b33d, #e8622c)" }} /></span>
          )}
        </div>
        <p className="mt-2.5 text-[0.8125rem] text-ink-2">{line}</p>
      </Card>
    </button>
  );
}

function Insight({ moji, title, body }: { moji: MojiName; title: string; body: string }) {
  return (
    <div className="flex gap-3 px-4 py-4">
      <Moji name={moji} size={24} className="mt-0.5" />
      <div><p className="text-[0.9375rem] font-medium">{title}</p><p className="mt-0.5 text-[0.875rem] text-ink-2">{body}</p></div>
    </div>
  );
}

/** Last ~30 days as a calendar: a ring per day, green when the goal was hit, blue otherwise. */
function MonthCalendar({ days, goal, firstDay, hover, onHover }: { days: { date: string; oz: number; goal?: number; future?: boolean }[]; goal: number; firstDay: string | null; hover: number | null; onHover: (i: number | null) => void }) {
  const lead = days.length ? new Date(`${days[0].date}T12:00:00`).getDay() : 0;
  const last = days.length - 1;
  return (
    <div className="mt-5">
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="caps pb-1 text-[0.625rem] text-ink-3">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {days.map((d, i) => {
          const g = d.goal ?? goal;
          const frac = g > 0 ? d.oz / g : 0;
          const met = d.oz >= g && g > 0;
          const color = met ? "var(--good)" : "var(--hydro)";
          const date = new Date(`${d.date}T12:00:00`);
          const first = i === 0 || date.getDate() === 1;
          // Before the first log: just the date, faded, no ring and not tappable (0030a).
          if (firstDay && d.date < firstDay) return (
            <span key={d.date} className="relative mx-auto grid h-10 w-10 place-items-center opacity-40">
              <span className="num text-[12px] font-bold text-ink-3">{date.getDate()}</span>
              {first && <span className="caps absolute -top-2.5 left-1/2 -translate-x-1/2 text-[8px] text-ink-3">{date.toLocaleString("en-US", { month: "short" })}</span>}
            </span>
          );
          return (
            <button key={d.date} type="button" aria-label={`${fmtDay(d.date)}: ${fmtOz(d.oz)} oz${met ? ", goal hit" : ""}`}
              onClick={() => onHover(hover === i ? null : i)}
              className={`relative mx-auto grid place-items-center rounded-full transition ${hover === i ? "scale-110" : ""}`}>
              <Dial value={Math.min(1, frac)} size={40} stroke={4} color={color}>
                <span className={`num text-[12px] font-bold ${met ? "text-good" : d.oz > 0 ? "text-ink" : "text-ink-3"}`}>{date.getDate()}</span>
              </Dial>
              {met && <span className="absolute -right-0.5 -top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-good text-[8px] font-black text-white">✓</span>}
              {i === last && <span className="absolute -bottom-1.5 h-1 w-1 rounded-full bg-ink" />}
              {first && <span className="caps absolute -top-2.5 left-1/2 -translate-x-1/2 text-[8px] text-ink-3">{date.toLocaleString("en-US", { month: "short" })}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-center gap-4 text-[0.75rem] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-good" /> Goal hit</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-hydro" /> Not yet</span>
        <span className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-ink" /> Today</span>
      </div>
    </div>
  );
}

/** 3 months as one line of weekly averages (Mon to Sun), with the goal as a dashed line.
 *  Daily points were too jagged to read. Only days since the first log count, and today only once it's at goal. */
function LineChart({ days, goal, firstDay, today }: { days: DayTotal[]; goal: number; firstDay: string | null; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const weeks: { start: string; avg: number; hit: boolean }[] = [];
  const buckets = new Map<string, DayTotal[]>();
  for (const d of days) {
    if (firstDay && d.date < firstDay) continue;
    if (d.date === today && d.oz < (d.goal ?? goal)) continue;
    const t = Date.parse(`${d.date}T12:00:00Z`);
    const mon = new Date(t - weekdayIndex(d.date) * 864e5).toISOString().slice(0, 10);
    buckets.set(mon, [...(buckets.get(mon) ?? []), d]);
  }
  for (const [start, ds] of [...buckets.entries()].sort()) {
    const avg = ds.reduce((a, d) => a + d.oz, 0) / ds.length;
    const g = ds.reduce((a, d) => a + (d.goal ?? goal), 0) / ds.length;
    weeks.push({ start, avg, hit: avg >= g });
  }
  if (weeks.length < 2) return <p className="mt-6 py-16 text-center text-[0.875rem] text-ink-3">The 3-month line starts after your second week.</p>;
  const W = 340, H = 180, P = 8;
  const n = weeks.length;
  const max = Math.max(goal * 1.15, ...weeks.map((w) => w.avg));
  const x = (i: number) => P + (i / (n - 1)) * (W - 2 * P);
  const y = (oz: number) => H - P - (oz / max) * (H - 2 * P);
  const line = weeks.map((w, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(w.avg).toFixed(1)}`).join("");
  const area = `${line}L${x(n - 1).toFixed(1)},${H - P}L${x(0).toFixed(1)},${H - P}Z`;
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.min(n - 1, Math.max(0, Math.round((((e.clientX - r.left) / r.width) * W - P) / (W - 2 * P) * (n - 1)))));
  };
  const h = hover != null ? weeks[hover] : null;
  return (
    <div className="mt-6">
      <p className="mb-2 h-4 text-[0.75rem] text-ink-3">{h ? `Week of ${fmtDay(h.start, { month: "short", day: "numeric" })} · ${fmtOz(h.avg)} oz a day` : "Weekly average"}</p>
      <div className="relative h-[180px]">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full touch-none overflow-visible"
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} role="img" aria-label="Weekly average ounces over the last 3 months">
          <defs><linearGradient id="lc-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--hydro)" stopOpacity="0.25" /><stop offset="1" stopColor="var(--hydro)" stopOpacity="0" /></linearGradient></defs>
          <line x1={P} x2={W - P} y1={y(goal)} y2={y(goal)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <path d={area} fill="url(#lc-fill)" />
          <path d={line} fill="none" stroke="var(--hydro)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {weeks.map((w, i) => (
          <span key={w.start} aria-hidden className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white transition-all ${hover === i ? "h-3.5 w-3.5" : "h-2.5 w-2.5"}`}
            style={{ left: `${(x(i) / W) * 100}%`, top: y(w.avg), background: w.hit ? "var(--good)" : "var(--hydro)" }} />
        ))}
      </div>
      <div className="relative mt-2 h-4">
        {weeks.map((w, i) => ({ w, i })).filter(({ w, i }) => i === 0 || w.start.slice(5, 7) !== weeks[i - 1].start.slice(5, 7)).map(({ w, i }) => (
          <span key={w.start} className="caps absolute -translate-x-1/2 text-[0.625rem] text-ink-3" style={{ left: `${(x(i) / W) * 100}%` }}>{fmtDay(w.start, { month: "short" })}</span>
        ))}
      </div>
    </div>
  );
}

/** Monday-to-today plus the rest of the week as empty slots, so the chart always shows Mon to Sun. */
function padWeek(days: DayTotal[], today: string) {
  const rest = 6 - weekdayIndex(today);
  const t = Date.parse(`${today}T12:00:00Z`);
  return [...days, ...Array.from({ length: rest }, (_, i) => ({ date: new Date(t + (i + 1) * 864e5).toISOString().slice(0, 10), oz: 0, future: true }))];
}

function BarChart({ days, goal, firstDay, hover, onHover }: { days: { date: string; oz: number; goal?: number; future?: boolean }[]; goal: number; firstDay: string | null; hover: number | null; onHover: (i: number | null) => void }) {
  const pre = (d: { date: string; future?: boolean }) => !!d.future || (!!firstDay && d.date < firstDay);
  const max = Math.max(goal * 1.15, ...days.map((d) => d.oz));
  const goalPct = (goal / max) * 100;
  const n = days.length;
  const gap = n > 40 ? 1 : n > 10 ? 3 : 8;
  const labelEvery = n <= 7 ? 1 : n <= 30 ? 7 : 30;
  return (
    <div className="mt-6">
      <div className="relative h-[180px]" onPointerLeave={() => onHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-ink/30" style={{ bottom: `${goalPct}%` }}>
          <span className="caps absolute -top-5 right-0 rounded bg-surface/85 px-1 text-[0.625rem] text-ink-2">Goal {fmtOz(goal)}</span>
        </div>
        <div className="absolute inset-0 flex items-end" style={{ gap }}>
          {days.map((d, i) => pre(d) ? <span key={d.date} className="relative h-full flex-1" aria-hidden>{d.future && <span className="absolute inset-x-0 bottom-0 h-1 rounded-full bg-ink/10" />}</span> : (
            <button
              key={d.date} type="button" aria-label={`${fmtDay(d.date)}: ${fmtOz(d.oz)} oz`}
              onPointerEnter={() => onHover(i)} onClick={() => onHover(hover === i ? null : i)}
              className="relative flex h-full flex-1 items-end"
            >
              <span className="block w-full rounded-t-[4px] transition-all duration-300"
                style={{
                  height: `${Math.max(d.oz ? 2 : 0.5, (d.oz / max) * 100)}%`,
                  background: d.oz >= (d.goal ?? goal) ? "var(--good)" : "var(--hydro)",
                  opacity: hover == null || hover === i ? (d.oz >= (d.goal ?? goal) ? 1 : 0.8) : 0.3,
                }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex" style={{ gap }}>
        {days.map((d, i) => (
          <span key={d.date} className={`caps flex-1 overflow-visible whitespace-nowrap text-center text-[0.625rem] text-ink-3 ${pre(d) ? "opacity-40" : ""}`}>
            {(n - 1 - i) % labelEvery === 0 ? (n <= 7 ? fmtDay(d.date, { weekday: "short" }) : fmtDay(d.date, { month: "short", day: "numeric" })) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function HabitSection({ p, failed }: { p: HabitProfile | null; failed: boolean }) {
  // Holds its place while loading, so Insights below doesn't jump down when it arrives.
  if (!p) return failed ? null : <div aria-hidden data-tour="trends-rhythm"><SectionHeader title="Your rhythm" /><div className="skeleton h-[232px] rounded-[20px]" /></div>;
  const max = Math.max(1, ...p.hourly_avg_oz);
  const s = p.slump_start_hour;
  return (
    <>
      <SectionHeader title="Your rhythm" action={<span className="caps text-[0.6875rem] text-ink-3">Last {p.window_days} days</span>} />
      <div data-tour="trends-rhythm">
      {p.status === "ready" ? (
        <Card className="p-5 glass-clear">
          <div className="flex items-end justify-between">
            <div><Label>First sip</Label><p className="num mt-1 text-[24px] font-bold leading-none">{p.first_sip_minute != null ? clock(p.first_sip_minute) : "–"}</p></div>
            <div className="text-center"><Label>Peak hour</Label><p className="num mt-1 text-[24px] font-bold leading-none">{p.peak_hour != null ? clock(p.peak_hour * 60) : "–"}</p></div>
            <div className="text-right"><Label>Last sip</Label><p className="num mt-1 text-[24px] font-bold leading-none">{p.last_sip_minute != null ? clock(p.last_sip_minute) : "–"}</p></div>
          </div>
          <div className="mt-5 flex h-20 items-end gap-[3px]" role="img" aria-label={`Average ounces by hour of day${p.peak_hour != null ? `, peak around ${clock(p.peak_hour * 60)}` : ""}`}>
            {p.hourly_avg_oz.slice(5, 24).map((oz, i) => {
              const h = i + 5;
              const inSlump = s != null && h >= s && h < s + 3;
              return <span key={h} title={`${clock(h * 60)}: ${fmtOz(oz, 1)} oz`} className="flex-1 rounded-t-[3px]"
                style={{ height: `${Math.max(3, (oz / max) * 100)}%`, background: inSlump ? "var(--warn)" : h === p.peak_hour ? "var(--good)" : "rgba(47,211,240,0.55)" }} />;
            })}
          </div>
          <div className="caps mt-2 flex justify-between text-[0.625rem] text-ink-3"><span>5 AM</span><span>Noon</span><span>6 PM</span><span>11 PM</span></div>
          {s != null && <p className="mt-3 flex items-center gap-2 text-[0.75rem] text-ink-3"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-warn" /> Dry spell <span className="ml-2 inline-block h-2.5 w-2.5 rounded-sm bg-good" /> Peak</p>}
        </Card>
      ) : (
        <Card className="glass-clear">
          {buildInsights(p).slice(0, 1).map((i) => <Insight key={i.key} moji={i.moji} title={i.title} body={i.body} />)}
        </Card>
      )}
      </div>
    </>
  );
}
