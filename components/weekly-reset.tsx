"use client";

// Countdown to the Monday-midnight weekly leaderboard reset, with where you stand in each group.
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchGroup, type GroupSummary } from "@/lib/groups";
import { fmtOz } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";

type Standing = { id: string; name: string; rank: number; of: number; behind: number; lead: number };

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
  const [standings, setStandings] = useState<Standing[] | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const ids = groups.slice(0, 3).map((g) => g.id).join(",");
  useEffect(() => {
    let alive = true;
    Promise.all(ids.split(",").filter(Boolean).map((id) => fetchGroup(id, "week").catch(() => null))).then((res) => {
      if (!alive) return;
      const out: Standing[] = [];
      for (const g of res) {
        if (!g) continue;
        const ranked = g.members.filter((m) => m.visible);
        const i = ranked.findIndex((m) => m.is_me);
        if (i < 0) continue;
        const pct = (k: number) => Number(ranked[k]?.pct ?? 0);
        out.push({ id: g.group.id, name: g.group.name, rank: i + 1, of: ranked.length, behind: i > 0 ? pct(i - 1) - pct(i) : 0, lead: i === 0 && ranked.length > 1 ? pct(0) - pct(1) : 0 });
      }
      setStandings(out);
    });
    return () => { alive = false; };
  }, [ids]);

  if (!groups.length) return null;
  // 0183: the group name leads each row; the standing is "your rank in this group", not a ranking table.
  const pts = (n: number) => `${fmtOz(n)} ${n === 1 ? "pt" : "pts"}`;
  const spoken = (s: { name: string; of: number; rank: number; lead: number; behind: number }) =>
    s.of < 2 ? `${s.name}: invite friends to compete`
    : s.rank === 1 && s.lead <= 0 ? `${s.name}: tied for number 1`
    : `${s.name}: you're number ${s.rank}, ${s.rank === 1 ? `${fmtOz(s.lead)} ${s.lead === 1 ? "point" : "points"} ahead` : `${fmtOz(Math.max(1, s.behind))} ${Math.max(1, s.behind) === 1 ? "point" : "points"} back`}`;
  const reset = nextReset(now);
  const ms = reset.getTime() - now.getTime();
  const final = ms < 24 * 3600_000;
  const best = standings?.slice().sort((a, b) => a.rank - b.rank)[0];

  return (
    <div className={`mt-4 rounded-[20px] border p-4 ${final ? "border-amber-400/40 bg-amber-400/[0.07]" : "border-line bg-surface"}`}>
      <div className="flex items-center gap-3">
        <Moji name={final ? "flame" : "calendar"} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold">{final ? "Final day to climb the leaderboard" : "This week's leaderboard race"}</p>
          <p className="text-[0.8125rem] text-ink-3">{final ? "Resets tonight at midnight" : "Resets Monday at midnight"} · <span className={`num font-semibold ${final ? "text-warn" : "text-ink-2"}`}>{left(ms)} left</span></p>
        </div>
      </div>
      {best && (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
          {standings!.map((s) => (
            <li key={s.id}>
              <Link href={`/groups/${s.id}`} aria-label={spoken(s)} className="flex min-h-7 items-center gap-2 text-[0.8125rem]">
                <span className="min-w-0 flex-1 truncate text-ink-2">{s.name}</span>
                <span aria-hidden className="shrink-0 text-ink-3">
                  {s.of < 2 ? "Invite friends to compete" : s.rank === 1 && s.lead <= 0 ? <>Tied for <span className="num font-bold text-warn">#1</span></>
                    : <>You&apos;re <span className={`num font-bold ${s.rank === 1 ? "text-warn" : "text-ink-2"}`}>#{s.rank}</span> · {s.rank === 1 ? `+${pts(s.lead)}` : `${pts(Math.max(1, s.behind))} back`}</>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
