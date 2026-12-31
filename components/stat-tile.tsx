import type { ReactNode } from "react";

/** One of the three boxes under the ring on Home. With onClick it opens a pop-up. */
export function StatTile({ color, caption, dial, value, spoken, sub, onClick, label, tour }: { color: string; caption: string; dial: ReactNode; value: ReactNode; spoken: string; sub: ReactNode; onClick?: () => void; label?: string; /** Name the app tour finds it by. */ tour?: string }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag data-tour={tour} {...(onClick ? { type: "button" as const, onClick, "aria-haspopup": "dialog" as const, "aria-label": label ?? `${caption}: ${spoken}, ${sub}` } : { role: "group", "aria-label": `${caption}: ${spoken}, ${sub}` })}
      className={`flex flex-col items-center rounded-[20px] ${onClick ? "transition active:scale-[0.98]" : ""} border px-2 pb-3.5 pt-3 text-center shadow-[0_6px_20px_rgba(35,38,58,0.08)] backdrop-blur-xl`}
      style={{ borderColor: `color-mix(in srgb, ${color} 30%, transparent)`, background: `linear-gradient(180deg, color-mix(in srgb, ${color} 16%, rgba(255,255,255,0.85)), rgba(255,255,255,0.72))` }}>
      {/* 0162 follow-up: 10px captions use the darker -ink shade of the accent; the tint and ring keep the bright one. */}
      <p aria-hidden className="caps text-[0.625rem] font-semibold" style={{ color: color.replace(/^var\(--(hydro|good|warn|bad)\)$/, "var(--$1-ink)") }}>{caption}</p>
      <div aria-hidden className="mt-2">{dial}</div>
      <p aria-hidden className="num mt-2 text-[24px] font-bold leading-none text-ink [&_small]:text-[13px] [&_small]:font-semibold [&_small]:text-ink-2">{value}</p>
      <p aria-hidden className="mt-1.5 text-[0.6875rem] font-medium leading-tight text-ink-2">{sub}</p>
    </Tag>
  );
}
