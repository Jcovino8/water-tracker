"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Achievement, buildAchievements, errorText, fetchOverview, fmtOz } from "@/lib/tally";
import { Dial, Icon, Label, Notice, PageHeader, SectionHeader, Sheet, Skeleton } from "@/components/ui";

const tint: Record<Achievement["icon"], string> = {
  drop: "var(--hydro)", star: "var(--warn)", tag: "var(--hydro)", flame: "#ff8a3d", calendar: "var(--good)",
  bolt: "var(--warn)", wave: "var(--hydro)", trophy: "var(--warn)",
};

export default function AchievementsPage() {
  const [list, setList] = useState<Achievement[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Achievement | null>(null);

  useEffect(() => {
    fetchOverview(1).then((o) => setList(buildAchievements(o))).catch((e) => setError(errorText(e)));
  }, []);

  const unlocked = list?.filter((a) => a.unlocked) ?? [];
  const locked = (list?.filter((a) => !a.unlocked) ?? []).sort((a, b) => b.value / b.target - a.value / a.target);

  return (
    <div>
      <PageHeader title="Achievements" left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />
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
              <p className="text-[17px] font-semibold">{unlocked.length === list.length ? "Every badge earned" : `${list.length - unlocked.length} left to unlock`}</p>
              {locked[0] && <p className="mt-1 text-[14px] text-ink-2">Closest: <span className="text-ink">{locked[0].title}</span> · {Math.round((locked[0].value / locked[0].target) * 100)}%</p>}
            </div>
          </section>

          {unlocked.length > 0 && <><SectionHeader title="Earned" /><Grid items={unlocked} onOpen={setOpen} /></>}
          <SectionHeader title="In progress" />
          <Grid items={locked} onOpen={setOpen} />
        </>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open && (
          <div className="flex flex-col items-center pb-4 text-center">
            <Badge a={open} size={140} />
            <p className="mt-5 text-[16px]">{open.detail}</p>
            <p className="num mt-2 text-[20px] font-bold text-ink-2">{fmtOz(open.value)} / {fmtOz(open.target)}</p>
            <Label className="mt-1">{open.unlocked ? "Unlocked" : "Progress"}</Label>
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
          <p className={`mt-2.5 line-clamp-1 text-[13px] font-semibold ${a.unlocked ? "" : "text-ink-2"}`}>{a.title}</p>
          <p className="num text-[12px] text-ink-3">{a.unlocked ? "Earned" : `${Math.round((a.value / a.target) * 100)}%`}</p>
        </button>
      ))}
    </div>
  );
}

function Badge({ a, size }: { a: Achievement; size: number }) {
  const color = tint[a.icon];
  return (
    <Dial value={a.value / a.target} size={size} stroke={Math.max(4, size / 16)} color={a.unlocked ? color : "rgba(255,255,255,0.35)"}>
      <span className="grid place-items-center rounded-full" style={{ width: size * 0.62, height: size * 0.62, background: a.unlocked ? `color-mix(in srgb, ${color} 18%, transparent)` : "var(--surface-2)", color: a.unlocked ? color : "var(--text-3)" }}>
        <Icon name={a.unlocked ? a.icon : "lock"} size={size * 0.28} />
      </span>
    </Dial>
  );
}
