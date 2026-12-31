"use client";

// Where you stand in each group this week, and the countdown to the Monday-midnight reset. Shown in Crew's Groups section.
import { useEffect, useState } from "react";
import { putView, readView } from "@/lib/view-cache";
import { fetchGroup, rankScore, type GroupDetail, type GroupSummary } from "@/lib/groups";
import { ordinal, tieRanks } from "@/components/challenges";

type Standings = Record<string, string | null>;

/** My place by the group page's own rules, or null while I'm the only one or nobody has logged this week. */
function myPlace(g: GroupDetail) {
  const ranked = g.members.filter((m) => m.visible);
  if (g.members.length < 2 || ranked.every((m) => !Number(m.oz))) return null;
  const rank = tieRanks(ranked.map(rankScore))[ranked.findIndex((m) => m.is_me)];
  if (!rank || rank === "–") return null;
  const place = ordinal(Number(rank.replace("T-", "")));
  return rank.startsWith("T-") ? `Tied for ${place} this week` : `You're ${place} this week`;
}

/** Your place this week in your first few groups, by group id. */
export function useStandings(groups: GroupSummary[] | null) {
  const [standings, setStandings] = useState<Standings>(() => readView<Standings>("crew.places") ?? {});
  useEffect(() => { putView("crew.places", standings); }, [standings]);
  const ids = (groups ?? []).slice(0, 5).map((g) => g.id).join(",");
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    const load = () => ids.split(",").forEach((id) => {
      fetchGroup(id, "week").then((g) => { if (alive) setStandings((s) => ({ ...s, [id]: myPlace(g) })); }).catch(() => {}); // a failed refresh keeps the last one
    });
    load();
    // Friends keep logging while the app is in the background.
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVis); };
  }, [ids]);
  return standings;
}

/** Next local Monday 00:00 (weeks run Monday–Sunday, matching the server's date_trunc('week')). */
function nextReset(now: Date) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  return d;
}

function left(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d >= 1 ? `${d}d ${h}h` : h >= 1 ? `${h}h ${mm}m` : `${mm}m`;
}

export function ResetCountdown() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = nextReset(now).getTime() - now.getTime();
  const final = ms < 24 * 3600_000;
  return <span className={`text-[0.75rem] ${final ? "font-semibold text-warn" : "text-ink-3"}`}>{final ? "Final day" : "Week ends in"}{final ? " · " : " "}{left(ms)}{final ? " left" : ""}</span>;
}
