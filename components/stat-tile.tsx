import type { ReactNode } from "react";
import { Icon } from "@/components/ui";

/** One of the cards in the stack under the ring on Home. With onClick it opens a pop-up. */
export function StatTile({ color, caption, dial, value, spoken, sub, onClick, label }: { color: string; caption: string; dial: ReactNode; value: ReactNode; spoken: string; sub: ReactNode; onClick?: () => void; label?: string }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button" as const, onClick, "aria-haspopup": "dialog" as const, "aria-label": label ?? `${caption}: ${spoken}, ${sub}` } : { role: "group", "aria-label": `${caption}: ${spoken}, ${sub}` })}
      className={`flex w-full items-center gap-4 rounded-[20px] ${onClick ? "transition active:scale-[0.99]" : ""} border px-4 py-3 text-left shadow-[0_6px_20px_rgba(35,38,58,0.08)]`}
      style={{ borderColor: `color-mix(in srgb, ${color} 30%, transparent)`, background: `linear-gradient(100deg, color-mix(in srgb, ${color} 16%, #fff), color-mix(in srgb, ${color} 4%, #fff))` }}>
      <span aria-hidden className="shrink-0">{dial}</span>
      <span aria-hidden className="min-w-0 flex-1">
        {/* 0162 follow-up: small captions use the darker -ink shade of the accent; the tint and ring keep the bright one. */}
        <span className="caps block text-[0.6875rem] font-semibold" style={{ color: color.replace(/^var\(--(hydro|good|warn|bad)\)$/, "var(--$1-ink)") }}>{caption}</span>
        <span className="num mt-1 block text-[28px] font-bold leading-none text-ink [&_small]:text-[15px] [&_small]:font-semibold [&_small]:text-ink-2">{value}</span>
        <span className="mt-1 block text-[0.8125rem] font-medium leading-snug text-ink-2">{sub}</span>
      </span>
      {onClick && <Icon name="chevron" size={16} className="shrink-0 text-ink-3" />}
    </Tag>
  );
}
