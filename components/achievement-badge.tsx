"use client";

import Link from "next/link";
import { Achievement } from "@/lib/tally";
import { Dial, Icon } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

export function Badge({ a, size }: { a: Achievement; size: number }) {
  return (
    <Dial value={a.value / a.target} size={size} stroke={Math.max(4, size / 16)} color={a.unlocked ? "var(--warn)" : "rgba(35,38,58,0.25)"}>
      <span className="relative grid place-items-center">
        <Moji name={a.icon} size={size * 0.5} gray={!a.unlocked} color />
        {!a.unlocked && <span className="absolute -bottom-1 -right-1.5"><Moji name="lock" size={size * 0.22} /></span>}
      </span>
    </Dial>
  );
}

// Profile showcase: next badge to chase + a swipeable strip of earned and nearly-there badges.
export function AchievementShowcase({ list }: { list: Achievement[] }) {
  const earned = list.filter((a) => a.unlocked);
  const locked = list.filter((a) => !a.unlocked).sort((a, b) => b.value / b.target - a.value / a.target);
  const next = locked[0];
  const strip = [...earned].reverse().concat(locked.slice(1, 6)).slice(0, 12);
  const pct = next ? Math.round((next.value / next.target) * 100) : 100;
  return (
    <section className="mt-4 rounded-[20px] border border-line bg-surface p-4">
      <Link href="/achievements" className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[1.0625rem] font-semibold"><Moji name="trophy" size={22} color /> Achievements</span>
        <span className="num flex items-center gap-1 text-[14px] text-ink-2">{earned.length}/{list.length}<Icon name="chevron" size={14} /></span>
      </Link>
      {next ? (
        <Link href="/achievements" className="mt-4 flex items-center gap-4 rounded-[16px] bg-surface-2 p-3.5 transition active:scale-[0.99]">
          <Badge a={next} size={64} />
          <div className="min-w-0 flex-1">
            <p className="text-[0.75rem] font-semibold uppercase tracking-wide text-warn">Next up · {next.points} pts</p>
            <p className="truncate text-[1rem] font-semibold">{next.title}</p>
            <p className="truncate text-[0.8125rem] text-ink-2">{next.detail}</p>
            {next.target === 1 ? (
              // 0188: a one-step badge can only jump 0 to 100%, so a bar says nothing.
              <p className="mt-1 text-[0.8125rem] text-ink-3">One step</p>
            ) : <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
                <div className="h-full rounded-full bg-warn" style={{ width: `${Math.max(3, pct)}%` }} />
              </div>
              <p className="num mt-1 text-[12px] text-ink-3">{next.value.toLocaleString()} / {next.target.toLocaleString()} · {pct}%</p>
            </>}
          </div>
        </Link>
      ) : (
        <p className="mt-3 text-[0.875rem] text-ink-2">Every badge earned. Legendary.</p>
      )}
      <div className="-mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {strip.map((a) => (
          <Link key={a.key} href="/achievements" className="flex w-[4.75rem] shrink-0 flex-col items-center">
            <Badge a={a} size={60} />
            <p className={`mt-1.5 line-clamp-2 w-full text-balance text-center text-[0.6875rem] font-medium leading-tight ${a.unlocked ? "" : "text-ink-3"}`}>{a.title}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
