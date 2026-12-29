"use client";

// Countdown to the Monday-midnight weekly leaderboard reset, with where you stand in each group today and this week.
// Information only: it doesn't link anywhere.
import { useEffect, useState } from "react";
import { putView, readView } from "@/lib/view-cache";
import { fetchGroup, rankScore, type GroupDetail, type GroupSummary } from "@/lib/groups";
import { tieRanks } from "@/components/challenges";
import { Moji } from "@/components/tallymoji";

type Standing = { id: string; name: string; alone: boolean; today: string | null; week: string | null };

/** My rank by the group page's own rules ("1", "T-1"), or null while nobody has logged in that period. */
function myRank(g: GroupDetail) {
  const ranked = g.members.filter((m) => m.visible);
  if (ranked.every((m) => !Number(m.oz))) return null;
  return tieRanks(ranked.map(rankScore))[ranked.findIndex((m) => m.is_me)] ?? null;
}

/** Next local Monday 00:00 (weeks run Monday–Sunday, matching the server's date_trunc('week')). */
function nextReset(now: Date) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const add = ((8 - d.getDay()) % 7) || 7;
  d.setDate(d.getDate() + add);
  return d;
}

function left(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d >= 1) return `${d}d ${h}h`;
  if (h >= 1) return `${h}h ${mm}m`;
  return `${mm}m`;
}

export function WeeklyReset({ groups }: { groups: GroupSummary[] }) {
  const [now, setNow] = useState(() => new Date());
  const [standings, setStandings] = useState<Standing[] | null>(() => readView<Standing[]>("crew.standings") ?? null);
  useEffect(() => { if (standings) putView("crew.standings", standings); }, [standings]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const ids = groups.slice(0, 3).map((g) => g.id).join(",");
  useEffect(() => {
    let alive = true;
    const load = () => Promise.all(ids.split(",").filter(Boolean).map(async (id) => {
      const [today, week] = await Promise.all([fetchGroup(id, "today"), fetchGroup(id, "week")]);
      return { id, name: week.group.name, alone: week.members.length < 2, today: myRank(today), week: myRank(week) };
    }).map((p) => p.catch(() => null))).then((res) => {
      const ok = res.filter((x) => x !== null);
      if (alive && ok.length) setStandings(ok); // a failed refresh keeps the last standings
    });
    load();
    // Friends keep logging while the app is in the background.
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVis); };
  }, [ids]);

  if (!groups.length) return null;
  const reset = nextReset(now);
  const ms = reset.getTime() - now.getTime();
  const final = ms < 24 * 3600_000;

  return (
    <div className={`mt-4 rounded-[20px] border p-4 ${final ? "border-amber-400/40 bg-amber-400/[0.07]" : "border-line bg-surface"}`}>
      <div className="flex items-center gap-3">
        <Moji name={final ? "flame" : "calendar"} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold">{final ? "Final day to climb the leaderboard" : "Leaderboard race"}</p>
          <p className="text-[0.8125rem] text-ink-3">{final ? "Week resets tonight at midnight" : "Week resets Monday at midnight"} · <span className={`num font-semibold ${final ? "text-warn" : "text-ink-2"}`}>{left(ms)} left</span></p>
        </div>
      </div>
      {!!standings?.length && (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
          {standings.map((s) => (
            <li key={s.id} className="flex min-h-7 items-center gap-3 text-[0.8125rem]">
              <span className="min-w-0 flex-1 truncate text-ink-2">{s.name}</span>
              {s.alone ? <span className="shrink-0 text-ink-3">Invite friends to compete</span> : <>
                <Rank label="Today" rank={s.today} />
                <Rank label="Week" rank={s.week} />
              </>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Rank({ label, rank }: { label: string; rank: string | null }) {
  const tied = !!rank?.startsWith("T-");
  const n = rank?.replace("T-", "");
  return (
    <span className="shrink-0 text-ink-3">
      {label} <span className={`num font-bold ${n === "1" ? "text-warn" : "text-ink-2"}`}>{n ? `#${n}` : "–"}</span>{tied && " tied"}
    </span>
  );
}
