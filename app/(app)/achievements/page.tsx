"use client";
import { useCachedState } from "@/lib/view-cache";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Achievement, buildAchievements, errorText, fetchOverview, fmtOz } from "@/lib/tally";
import { Dial, Icon, Label, Notice, SectionHeader, Sheet, Skeleton } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { Badge } from "@/components/achievement-badge";

export default function AchievementsPage() {
  const [list, setList] = useCachedState<Achievement[] | null>("ach.list", null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Achievement | null>(null);
  // 0155: on a fresh account the rest stays collapsed behind "Show all"; remembered for the session.
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { const t = setTimeout(() => { try { if (sessionStorage.getItem("fathom:ach:all") === "1") setShowAll(true); } catch { /* storage off */ } }, 0); return () => clearTimeout(t); }, []);
  const expand = () => { setShowAll(true); try { sessionStorage.setItem("fathom:ach:all", "1"); } catch { /* storage off */ } };

  useEffect(() => {
    fetchOverview(1).then((o) => setList(buildAchievements(o))).catch((e) => setError(errorText(e)));
  }, [setList]);

  const unlocked = list?.filter((a) => a.unlocked) ?? [];
  const locked = (list?.filter((a) => !a.unlocked) ?? []).sort((a, b) => b.value / b.target - a.value / a.target || a.points - b.points);
  const upNext = locked.slice(0, 3), more = locked.slice(3);

  return (
    <div>
      <AppHeader title="Achievements" left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      {!list ? (
        <div className="mt-6 grid grid-cols-3 gap-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : (
        <>
          <section className="mt-6 flex items-center gap-5 rounded-[20px] border border-line bg-surface p-5">
            <Dial value={unlocked.length / list.length} size={96} stroke={9} color="var(--warn)">
              <p className="num text-[30px] font-bold leading-none">{unlocked.length}</p>
              <p className="num text-[13px] text-ink-3">of {list.length}</p>
            </Dial>
            <div>
              <p className="text-[1.0625rem] font-semibold">{unlocked.length === list.length ? "Every badge earned" : `${list.length - unlocked.length} left to unlock`}</p>
              {locked[0] && (unlocked.length === 0
                ? <p className="mt-1 text-[0.875rem] text-ink-2">Start with <span className="text-ink">{locked[0].title}</span>. {locked[0].detail.replace(/[.]?$/, ".")}</p>
                : <p className="mt-1 text-[0.875rem] text-ink-2">Closest: <span className="text-ink">{locked[0].title}</span> · {Math.round((locked[0].value / locked[0].target) * 100)}%</p>)}
            </div>
          </section>

          {upNext.length > 0 && <>
            <SectionHeader title="Up next" />
            <div className="space-y-2">{upNext.map((a) => <UpNextRow key={a.key} a={a} onOpen={setOpen} />)}</div>
          </>}
          {unlocked.length > 0 && <><SectionHeader title="Earned" /><Grid items={unlocked} onOpen={setOpen} /></>}
          {more.length > 0 && (unlocked.length === 0 && !showAll ? (
            <button type="button" onClick={expand} className="mt-4 flex h-12 w-full items-center justify-between rounded-[16px] border border-line bg-surface px-4 text-[0.9375rem] font-semibold active:scale-[0.99]">
              Show all {more.length}<Icon name="chevron" size={16} className="text-ink-3" />
            </button>
          ) : <><SectionHeader title="More to unlock" /><Grid items={more} onOpen={setOpen} /></>)}
        </>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open && (
          <div className="flex flex-col items-center pb-4 text-center">
            <Badge a={open} size={140} />
            <p className="mt-5 text-[1rem]">{open.detail}</p>
            {open.target === 1 ? <Label className="mt-2">{open.unlocked ? "Unlocked" : "One step"}</Label> : <>{/* 0188: no "0 / 1" for one-step badges */}
              <p className="num mt-2 text-[20px] font-bold text-ink-2">{fmtOz(open.value)} / {fmtOz(open.target)}</p>
              <Label className="mt-1">{open.unlocked ? "Unlocked" : "Progress"}</Label>
            </>}
            <p className="num mt-4 rounded-full bg-hydro/10 px-4 py-1.5 text-[15px] font-bold text-hydro">{open.unlocked ? `+${open.points} pts earned` : `Worth ${open.points} pts`}</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Grid({ items, onOpen }: { items: Achievement[]; onOpen: (a: Achievement) => void }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {items.map((a) => (
        <button key={a.key} type="button" onClick={() => onOpen(a)} className="flex flex-col items-center rounded-[20px] border border-line bg-surface px-2 pb-3 pt-4 transition active:scale-[0.97]">
          <Badge a={a} size={72} />
          <p className={`mt-2.5 line-clamp-2 min-h-[2lh] text-balance text-center text-[0.8125rem] font-semibold leading-tight ${a.unlocked ? "" : "text-ink-2"}`}>{a.title}</p>
          <p className="num text-[12px] text-ink-3">{a.unlocked ? "Earned · " : a.value > 0 ? `${Math.round((a.value / a.target) * 100)}% · ` : ""}<span className={a.unlocked ? "text-hydro" : ""}>{a.points} pts</span></p>
        </button>
      ))}
    </div>
  );
}

/** A reachable locked badge as a full-width row with its progress (0155). */
function UpNextRow({ a, onOpen }: { a: Achievement; onOpen: (a: Achievement) => void }) {
  const pct = Math.max(0, Math.min(100, Math.round((a.value / a.target) * 100)));
  return (
    <button type="button" onClick={() => onOpen(a)} aria-label={`${a.title}, ${a.detail}, ${a.target === 1 ? "" : `${pct} percent, `}${a.points} points`}
      className="flex w-full items-center gap-3 rounded-[20px] border border-line bg-surface p-3 pr-4 text-left transition active:scale-[0.99]">
      <Badge a={a} size={48} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">{a.title}</span>
        <span className="block truncate text-[0.8125rem] text-ink-2">{a.detail}</span>
        {a.target !== 1 && <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-warn" style={{ width: `${pct}%` }} /></span>}
      </span>
      <span className="num shrink-0 text-[15px] font-bold text-hydro">+{a.points}</span>
    </button>
  );
}
