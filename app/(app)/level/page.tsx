"use client";
import { useCachedState } from "@/lib/view-cache";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card, Icon, Label, Notice, SectionHeader, Skeleton } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { Moji } from "@/components/tallymoji";
import { LevelBadge, LevelBar, useLevelUp } from "@/components/level";
import { buildAchievements, errorText, fetchOverview, fetchTapOz, fmtOz, type Overview } from "@/lib/tally";
import { TAP_POINTS_PER_100_OZ, computeLevel, levelTitle, pointsForLevel } from "@/lib/levels";

export default function LevelPage() {
  const [overview, setOverview] = useCachedState<Overview | null>("level.overview", null);
  const [tapOz, setTapOz] = useCachedState("level.tapOz", 0);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetchOverview(1), fetchTapOz()]).then(([o, t]) => { setOverview(o); setTapOz(t); }).catch((e) => setError(errorText(e)));
  }, [setOverview, setTapOz]);

  const achievements = useMemo(() => (overview ? buildAchievements(overview) : []), [overview]);
  const info = useMemo(() => (overview ? computeLevel(achievements, tapOz) : null), [overview, achievements, tapOz]);
  useLevelUp(info);

  const ladder = useMemo(() => {
    if (!info) return [];
    const start = Math.max(1, info.level - 2);
    return Array.from({ length: 7 }, (_, i) => start + i);
  }, [info]);
  const nextUp = achievements.filter((a) => !a.unlocked).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 4);

  return (
    <div>
      <AppHeader title="Level" left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      {!info ? (
        <div className="mt-6 space-y-4"><Skeleton className="h-64" /><Skeleton className="h-40" /></div>
      ) : (
        <>
          <section className="mt-6 flex flex-col items-center text-center">
            <LevelBadge level={info.level} size={132} />
            <p className="num mt-4 text-[30px] font-bold uppercase leading-none tracking-wide">Level {info.level}</p>
            <p className="mt-1 text-[1rem] text-hydro">{info.title}</p>
            <div className="mt-5 w-full">
              <LevelBar info={info} />
              <div className="mt-2 flex justify-between text-[0.8125rem] text-ink-3">
                <span className="num">{info.points.toLocaleString()} pts</span>
                <span className="num">{info.next.toLocaleString()} pts · Level {info.level + 1}</span>
              </div>
            </div>
          </section>

          <Card className="mt-6 grid grid-cols-2 divide-x divide-line py-4">
            <div className="text-center">
              <p className="num text-[26px] font-bold leading-none">{info.achievementPoints.toLocaleString()}</p>
              <Label className="mt-1.5">From achievements</Label>
            </div>
            <div className="text-center">
              <p className="num text-[26px] font-bold leading-none">{info.tapPoints.toLocaleString()}</p>
              <Label className="mt-1.5">{tapOz > 0 ? `From ${fmtOz(tapOz)} oz of taps` : "From taps"}</Label>
            </div>
          </Card>

          <SectionHeader title="How to earn" />
          <Card className="space-y-3 p-4 text-[0.875rem] text-ink-2">
            <p className="flex items-start gap-3"><Moji name="trophy" size={24} /><span><span className="font-semibold text-ink">Unlock achievements.</span> Quick wins are worth 10 to 40 pts. Long streaks and big lifetime totals are worth up to 2,000.</span></p>
            <p className="flex items-start gap-3"><Moji name="tap" size={24} /><span><span className="font-semibold text-ink">Tap your Fathom tag.</span> Every 100 oz you log by tapping earns {TAP_POINTS_PER_100_OZ} pts. Manual entries don&apos;t count toward points, so levels stay honest.</span></p>
          </Card>

          {nextUp.length > 0 && (
            <>
              <SectionHeader title="Closest points" action={<Link href="/achievements" className="caps text-[0.6875rem] text-hydro">All</Link>} />
              <div className="space-y-2">
                {nextUp.map((a) => (
                  <div key={a.key} className="flex items-center gap-3 rounded-[18px] border border-line bg-surface px-4 py-3">
                    <Moji name={a.icon} size={28} gray />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.9375rem] font-semibold">{a.title}</span>
                      <span className="block truncate text-[0.8125rem] text-ink-3">{a.detail} · {Math.round((a.value / a.target) * 100)}%</span>
                    </span>
                    <span className="num text-[15px] font-bold text-hydro">+{a.points}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <SectionHeader title="Levels" />
          <div className="overflow-hidden rounded-[20px] border border-line">
            {ladder.map((l) => {
              const reached = l <= info.level, current = l === info.level;
              return (
                <div key={l} className={`flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 ${current ? "bg-hydro/[0.07]" : "bg-surface"}`}>
                  <span className={reached ? "" : "opacity-40"}><LevelBadge level={l} size={36} /></span>
                  <span className={`flex-1 text-[0.9375rem] ${reached ? "font-semibold" : "text-ink-3"}`}>{levelTitle(l)}{current && <span className="ml-2 text-[0.75rem] text-hydro">You</span>}</span>
                  <span className="num text-[14px] text-ink-3">{pointsForLevel(l).toLocaleString()} pts</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 pb-6 text-center text-[0.8125rem] text-ink-3">There&apos;s no top level. Keep tapping.</p>
        </>
      )}
    </div>
  );
}
