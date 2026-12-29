"use client";

import { track } from "@/lib/analytics";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { wasVisited } from "@/lib/view-cache";
import { motion } from "motion/react";
import { Avatar, Dial, Icon } from "@/components/ui";
import { celebrateLevel } from "@/lib/celebrate";
import { checkLevelUp, type LevelInfo } from "@/lib/levels";
import { useSession } from "@/components/app-shell";

/** Hexagon level badge with the level number, like a game rank. */
export function LevelBadge({ level, size = 56 }: { level: number; size?: number }) {
  const id = `lvl-${useId().replace(/:/g, "")}`; // unique per badge: /level renders several of one size (0129)
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`Level ${level}`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7DE8FF" /><stop offset="1" stopColor="#1596C2" /></linearGradient>
        </defs>
        <path d="M50 3 92 27v46L50 97 8 73V27z" fill={`url(#${id})`} />
        <path d="M50 11 85 31v38L50 89 15 69V31z" fill="#04131a" opacity="0.92" />
      </svg>
      <span aria-hidden className="num relative font-bold leading-none text-white" style={{ fontSize: size * (level >= 100 ? 0.3 : 0.4) }}>{level}</span>
    </span>
  );
}

/** Thin progress bar toward the next level. */
export function LevelBar({ info, className = "" }: { info: LevelInfo; className?: string }) {
  const path = usePathname();
  const [settled] = useState(() => wasVisited(path)); // same rule as the rings
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-surface-3 ${className}`}>
      <motion.div className="h-full rounded-full bg-hydro" initial={settled ? false : { width: 0 }} animate={{ width: `${Math.max(2, info.progress * 100)}%` }} transition={{ type: "spring", stiffness: 90, damping: 18 }} />
    </div>
  );
}

/** Compact card for the profile; links to the full level page. */
export function LevelCard({ info }: { info: LevelInfo }) {
  return (
    <Link href="/level" className="mt-4 flex items-center gap-4 rounded-[20px] border border-line bg-surface p-4 transition active:scale-[0.99]">
      <LevelBadge level={info.level} size={58} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[1.0625rem] font-semibold">Level {info.level} · {info.title}</span>
          <span className="num shrink-0 text-[13px] text-ink-3">{info.points.toLocaleString()} pts</span>
        </span>
        <LevelBar info={info} className="mt-2" />
        <span className="mt-1.5 block text-[0.8125rem] text-ink-3">{(info.next - info.points).toLocaleString()} pts to Level {info.level + 1}</span>
      </span>
      <Icon name="chevron" size={16} className="text-ink-3" />
    </Link>
  );
}

/** Celebrate once when the user crosses into a new level. */
export function useLevelUp(info: LevelInfo | null) {
  const level = info?.level, title = info?.title;
  const { userId } = useSession();
  useEffect(() => {
    if (!level) return;
    const up = checkLevelUp(level, userId);
    if (up) { celebrateLevel(up, title ?? ""); track("level_up", { level: up }); }
  }, [level, title, userId]);
}

/** Profile photo wrapped in a ring that fills toward the next level, with the level number badge. */
export function AvatarLevel({ name, url, info, size = 38 }: { name: string; url: string | null; info: LevelInfo | null; size?: number }) {
  const ring = size + 10;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: ring, height: ring }}>
      <Dial value={info?.progress ?? 0} size={ring} stroke={3} color="var(--hydro)" track="rgba(35,38,58,0.08)">
        <Avatar name={name} url={url} size={size} />
      </Dial>
      {info && (
        <motion.span className="absolute -bottom-1 -right-1.5" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
          <LevelBadge level={info.level} size={22} />
        </motion.span>
      )}
    </span>
  );
}
