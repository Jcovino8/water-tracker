"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { buildAchievements, type Overview } from "@/lib/tally";
import { computeLevel } from "@/lib/levels";
import { AvatarLevel } from "@/components/level";
import { Moji } from "@/components/tallymoji";
import { Icon, Notice, SectionHeader, Skeleton } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { errorText } from "@/lib/errors";

type Friend = {
  id: string; name: string; username: string | null; avatar_url: string | null; shares: boolean; is_friend: boolean;
  stats: (Pick<Overview, "today_oz" | "today_goal_oz" | "current_streak" | "best_streak" | "goal_days" | "active_days" | "lifetime_oz" | "total_logs" | "nfc_logs" | "first_day"> & { tap_oz: number; daily: { date: string; oz: number; goal: number }[] }) | null;
};

export default function FriendProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [f, setF] = useState<Friend | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sb.rpc("get_friend_profile", { p_user: id }).then(({ data, error }) => {
      if (error) setError(/not found/.test(error.message) ? "Profile not available." : errorText(error));
      else setF(data as Friend);
    });
  }, [id]);

  const s = f?.stats ?? null;
  const achievements = useMemo(() => (s ? buildAchievements({ ...s, daily: [], best_day: null } as unknown as Overview) : null), [s]);
  const level = useMemo(() => (achievements && s ? computeLevel(achievements, s.tap_oz ?? 0) : null), [achievements, s]);
  const week = s?.daily.slice(-7) ?? [];
  const weekHit = week.filter((d) => d.oz >= d.goal && d.goal > 0).length;
  const todayPct = s && s.today_goal_oz > 0 ? Math.min(100, Math.round((s.today_oz / s.today_goal_oz) * 100)) : 0;
  const earned = achievements?.filter((a) => a.unlocked) ?? [];

  const back = <button type="button" onClick={() => router.back()} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></button>;

  return (
    <div>
      <AppHeader title="Profile" left={back} />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      {!f && !error && <div className="mt-6 space-y-3"><Skeleton className="h-28" /><Skeleton className="h-24" /></div>}
      {f && (
        <>
          <section className="mt-4 flex flex-col items-center text-center">
            <AvatarLevel name={f.name} url={f.avatar_url} info={level} size={80} />
            <h2 className="mt-3 text-[1.375rem] font-bold">{f.name}</h2>
            <p className="text-[0.875rem] text-ink-3">{[f.username && `@${f.username}`, level && `Level ${level.level} · ${level.title}`].filter(Boolean).join(" · ")}</p>
          </section>

          {!f.shares || !s ? (
            <p className="mt-8 text-center text-[0.9375rem] text-ink-3">{f.is_friend ? `${f.name.split(" ")[0]} keeps their totals private.` : `Add ${f.name.split(" ")[0]} as a friend to see their stats.`}</p>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-3 gap-2">
                {[
                  { v: `${todayPct}%`, l: "Today" },
                  { v: String(s.current_streak), l: "Day streak" },
                  { v: `${weekHit}/7`, l: "Goals this week" },
                ].map((x) => (
                  <div key={x.l} className="rounded-[16px] border border-line bg-surface p-3 text-center">
                    <p className="num text-[24px] font-bold leading-none">{x.v}</p>
                    <p className="mt-1.5 text-[0.75rem] text-ink-3">{x.l}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-[16px] border border-line bg-surface p-3 text-center"><p className="num text-[20px] font-bold leading-none">{s.best_streak}</p><p className="mt-1.5 text-[0.75rem] text-ink-3">Best streak</p></div>
                <div className="rounded-[16px] border border-line bg-surface p-3 text-center"><p className="num text-[20px] font-bold leading-none">{s.goal_days}</p><p className="mt-1.5 text-[0.75rem] text-ink-3">Goal days</p></div>
              </div>

              <SectionHeader title={`Achievements · ${earned.length}`} />
              {earned.length === 0 ? <p className="px-1 text-[0.9375rem] text-ink-3">None yet.</p> : (
                <div className="grid grid-cols-4 gap-3">
                  {earned.map((a) => (
                    <div key={a.key} className="flex flex-col items-center text-center">
                      <Moji name={a.icon} size={40} title={a.title} />
                      <p className="mt-1 line-clamp-2 text-[0.6875rem] leading-tight text-ink-2">{a.title}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
