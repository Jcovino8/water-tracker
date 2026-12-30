"use client";

import { usePathname } from "next/navigation";
import { haptic as hapticImpl } from "@/lib/feedback";
import { wasVisited } from "@/lib/view-cache";
import { isNative, nativeHaptic, nativeSuccessHaptic } from "@/lib/native";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { createPortal } from "react-dom";
import { ButtonHTMLAttributes, InputHTMLAttributes, KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { initials } from "@/lib/tally";
import { Moji, MojiName } from "@/components/tallymoji";

// ---------------------------------------------------------------- icons
const paths = {
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  trends: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  crew: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.75",
  user: "M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  drop: "M12 2.7s7 7.3 7 12.3a7 7 0 0 1-14 0c0-5 7-12.3 7-12.3z",
  flame: "M12 22a7 7 0 0 0 7-7c0-4-3-6.5-4-10-2.5 1.5-4 4-4 6.5C9.5 10 8.7 9 8.5 7.5 6.5 9.5 5 12 5 15a7 7 0 0 0 7 7z",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3",
  wave: "M2 12c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-3 5 0M2 18c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-3 5 0M2 6c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-3 5 0",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
  tag: "M5 12a7 7 0 0 1 7-7M8.5 12A3.5 3.5 0 0 1 12 8.5M2 12A10 10 0 0 1 12 2M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  chevron: "m9 6 6 6-6 6",
  "arrow-up-right": "M7 17 17 7M9 7h8v8",
  "arrow-down-right": "M7 7l10 10M17 9v8H9",
  back: "m15 6-6 6 6 6",
  close: "M6 6l12 12M18 6 6 18",
  check: "m5 12.5 4.5 4.5L19 7",
  flag: "M5 21V4m0 0h11l-2 4 2 4H5",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  bottle: "M10 2h4v3l2 3v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8l2-3z",
  target: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  logout: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  copy: "M8 8h12v12H8zM4 16V4h12",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  share: "M12 15V3M7 8l5-5 5 5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7",
  // 0143: so no two Profile rows share a glyph.
  "heart-pulse": "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7zM3.2 12h6.3l.5-1 2 4.5 2-7 1.5 3.5h5.3",
  "chart-dots": "M3 21h18M5.9 15.8l5.2-7.6M13.1 8l4.8 4M5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM12 8.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM19 14.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  compass: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z",
  "user-x": "M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 8l5 5M22 8l-5 5",
  doc: "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6",
  pill: "M10.5 20.5l10-10a5 5 0 1 0-7-7l-10 10a5 5 0 1 0 7 7zM8.5 8.5l7 7",
} as const;
export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, className = "", stroke = 2 }: { name: IconName; size?: number; className?: string; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

// ---------------------------------------------------------------- dial
/** WHOOP-style ring. `value` 0..1 (can exceed 1). `marker` 0..1 draws a pace tick. */
/** Ring gauge. Pass `segments` to fill it with stacked colored arcs (e.g. water, then coffee). */
export function Dial({
  value, size = 240, stroke = 14, color = "var(--hydro)", marker, children, track = "rgba(35,38,58,0.08)", segments, label, pulse = 0,
}: { value: number; size?: number; stroke?: number; color?: string; marker?: number; children?: ReactNode; track?: string; segments?: { value: number; color: string }[];
  /** Bump to play one soft glow pulse in var(--good) after a quick ring sweep (goal hit, 0025). */
  pulse?: number;
  /** When set, the dial is one image node for VoiceOver with this sentence, and its parts are hidden (0032). */
  label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(value, 1));
  const id = useId().replace(/:/g, "");
  const m = marker != null ? Math.max(0, Math.min(marker, 1)) : null;
  const mAngle = m != null ? m * 2 * Math.PI - Math.PI / 2 : 0;
  // MotionConfig reducedMotion="user" only stops transforms; the stroke sweep needs its own switch (0032).
  const still = useReducedMotion();
  const path = usePathname();
  // Fill from zero only the first time a tab opens; coming back, the ring is already where it was.
  const [settled] = useState(() => wasVisited(path));
  const skip = still || settled;
  const sweep = { duration: still ? 0 : pulse ? 0.5 : 1.1, ease: [0.22, 1, 0.36, 1] as const };
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} className="absolute inset-0 overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.55" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {segments && segments.some((sg) => sg.value > 0) ? (() => {
          // Stacked arcs: each starts where the previous ended. Drawn last-to-first so earlier arcs sit on top.
          let start = 0;
          const arcs = segments.map((sg) => {
            const len = Math.max(0, Math.min(sg.value, 1 - start));
            const a = { ...sg, start, len };
            start += len;
            return a;
          }).filter((a) => a.len > 0);
          return [...arcs].reverse().map((a, i) => (
            <motion.circle key={`${a.color}-${i}`}
              cx={size / 2} cy={size / 2} r={r} fill="none" stroke={a.color} strokeWidth={stroke} strokeLinecap="round"
              initial={skip ? false : { strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${a.len * c} ${c}` }}
              transition={sweep}
              transform={`rotate(${-90 + a.start * 360} ${size / 2} ${size / 2})`}
              style={{ filter: size > 120 ? `drop-shadow(0 0 8px color-mix(in srgb, ${a.color} 40%, transparent))` : undefined }}
            />
          ));
        })() : (
          <motion.circle
            cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#g${id})`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={c} initial={skip ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }}
            transition={sweep}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ filter: size > 120 ? `drop-shadow(0 0 10px color-mix(in srgb, ${color} 45%, transparent))` : undefined }}
          />
        )}
        {m != null && m > 0 && (
          <line
            x1={size / 2 + Math.cos(mAngle) * (r - stroke / 2 - 3)} y1={size / 2 + Math.sin(mAngle) * (r - stroke / 2 - 3)}
            x2={size / 2 + Math.cos(mAngle) * (r + stroke / 2 + 3)} y2={size / 2 + Math.sin(mAngle) * (r + stroke / 2 + 3)}
            stroke="var(--text)" strokeWidth={3} strokeLinecap="round"
          />
        )}
      </svg>
      {pulse > 0 && !still && (
        <motion.span key={pulse} aria-hidden className="pointer-events-none absolute inset-0 rounded-full"
          style={{ boxShadow: `0 0 0 ${stroke / 2}px color-mix(in srgb, var(--good) 55%, transparent), 0 0 36px 6px color-mix(in srgb, var(--good) 45%, transparent)` }}
          initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: [0, 1, 0], scale: [0.97, 1.03, 1] }}
          transition={{ delay: 0.5, duration: 0.9, ease: "easeOut" }} />
      )}
      <div className="relative text-center" aria-hidden={label ? true : undefined}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- layout bits
export function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`caps text-[0.6875rem] text-ink-2 ${className}`}>{children}</p>;
}

export function Card({ children, className = "", onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const cls = `rounded-[20px] border border-line bg-surface ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} block w-full text-left transition active:scale-[0.99]`}>{children}</button>
  ) : (
    <div className={cls}>{children}</div>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-center justify-between px-1">
      <h2 className="caps text-[0.8125rem] text-ink">{title}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, right, left }: { title: string; subtitle?: string; right?: ReactNode; left?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-3 pb-3 pt-[calc(env(safe-area-inset-top)+20px)]">
      <div className="flex min-w-0 items-center gap-3">
        {left}
        <div className="min-w-0">
          {subtitle && <Label>{subtitle}</Label>}
          <h1 className="num truncate text-[30px] font-bold uppercase leading-tight tracking-wide">{title}</h1>
        </div>
      </div>
      {right}
    </header>
  );
}

// ---------------------------------------------------------------- controls
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "hydro";
const btnStyles: Record<BtnVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink/90",
  hydro: "bg-hydro text-white hover:brightness-110",
  secondary: "bg-surface-3 text-ink hover:bg-ink/15",
  ghost: "bg-transparent text-ink-2 hover:text-ink",
  danger: "bg-bad/15 text-bad hover:bg-bad/25",
};
export function Button({
  variant = "primary", size = "md", loading, className = "", children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  const sz = size === "lg" ? "min-h-14 px-6 py-2 text-[1rem]" : size === "sm" ? "min-h-9 px-3.5 py-1 text-[0.8125rem]" : "min-h-12 px-5 py-2 text-[0.9375rem]";
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition active:scale-[0.97] disabled:opacity-40 ${sz} ${btnStyles[variant]} ${className}`}
    >
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : children}
    </button>
  );
}

export function IconButton({ name, label, onClick, className = "" }: { name: IconName; label: string; onClick?: () => void; className?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-ink transition active:scale-95 ${className}`}>
      <Icon name={name} size={18} />
    </button>
  );
}

/** Pill segmented control. kind "choice" (default) is a form choice: radiogroup/radio with aria-checked. kind "tabs"
 * switches views: tablist/tab. Both use one tab stop (roving tabindex) and arrow keys move the selection (0174). */
export function Segmented<T extends string>({ value, options, onChange, className = "", label, kind = "choice" }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string;
  /** Accessible name of the group, e.g. "Units". */
  label: string; kind?: "choice" | "tabs";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, options.findIndex((o) => o.value === value));
  const tabs = kind === "tabs";
  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : step ? (current + step + options.length) % options.length : -1;
    if (to < 0 || !options.length) return;
    e.preventDefault();
    onChange(options[to].value);
    refs.current[to]?.focus();
  }
  return (
    <div className={`flex rounded-full bg-surface-2 p-1 ${className}`} role={tabs ? "tablist" : "radiogroup"} aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role={tabs ? "tab" : "radio"}
            {...(tabs ? { "aria-selected": on } : { "aria-checked": on })} tabIndex={i === current ? 0 : -1} onClick={() => onChange(o.value)}
            className={`caps relative h-9 flex-1 rounded-full text-[0.75rem] transition ${on ? "text-ink" : "text-ink-2"}`}
          >
            {on && <motion.span layoutId={`seg-${options.map((x) => x.value).join("")}`} className="absolute inset-0 rounded-full bg-white shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, hint, error, right, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string; right?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      <span className="caps mb-2 block text-[0.6875rem] text-ink-2">{label}</span>
      <span className={`flex h-[52px] items-center rounded-[14px] border bg-surface-2 px-4 transition focus-within:border-ink/40 ${error ? "border-bad/60" : "border-line"}`}>
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-msg` : undefined} {...rest}
          className="h-full w-full min-w-0 bg-transparent text-[1rem] text-ink outline-none placeholder:text-ink-3" />
        {right}
      </span>
      {(error || hint) && <span id={`${id}-msg`} className={`mt-1.5 block text-[0.75rem] ${error ? "text-bad" : "text-ink-3"}`}>{error || hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition ${checked ? "bg-good" : "bg-ink/15 ring-1 ring-inset ring-ink/20"}`}>
      <motion.span layout className="absolute top-[3px] h-6 w-6 rounded-full bg-white shadow" style={{ left: checked ? 23 : 3 }} />
    </button>
  );
}

export function Avatar({ name, url, size = 40, ring }: { name: string; url?: string | null; size?: number; ring?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#1d3b44] to-[#0e1a1f] font-semibold text-hydro ${ring ? "ring-2 ring-hydro ring-offset-2 ring-offset-black" : ""}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- user avatars from arbitrary hosts */}
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : initials(name)}
    </span>
  );
}

export function ListRow({ icon, title, detail, value, onClick, danger, href }: { icon?: IconName; title: string; detail?: string; value?: ReactNode; onClick?: () => void; danger?: boolean; href?: string }) {
  const inner = (
    <>
      {icon && <span className={`grid h-9 w-9 shrink-0 place-items-center ${danger ? "text-bad" : "text-ink-2"}`}><Icon name={icon} size={20} /></span>}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[0.9375rem] font-medium ${danger ? "text-bad" : ""}`}>{title}</span>
        {detail && <span className="block truncate text-[0.8125rem] text-ink-3">{detail}</span>}
      </span>
      {value != null && <span className="shrink-0 text-[0.875rem] text-ink-2">{value}</span>}
      {(onClick || href) && !danger && <Icon name="chevron" size={16} className="shrink-0 text-ink-3" />}
    </>
  );
  const cls = "flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-ink/5";
  if (href) return <a href={href} className={cls}>{inner}</a>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

export function ListGroup({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">{children}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-[20px] ${className}`} />;
}

export function EmptyState({ icon, moji, title, body, action }: { icon?: IconName; moji?: MojiName; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {moji ? <Moji name={moji} size={52} className="mb-4" /> : icon ? <span className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-surface-2 text-ink-2"><Icon name={icon} size={24} /></span> : null}
      <p className="text-[1rem] font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-[280px] text-[0.875rem] text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "bad", children }: { tone?: "bad" | "good" | "info"; children: ReactNode }) {
  const c = tone === "bad" ? "border-bad/30 bg-bad/10 text-[#a3303b]" : tone === "good" ? "border-good/30 bg-good/10 text-[#22684b]" : "border-line bg-surface-2 text-ink-2";
  return <div role={tone === "bad" ? "alert" : "status"} className={`rounded-[14px] border px-4 py-3 text-[0.875rem] ${c}`}>{children}</div>;
}

// ---------------------------------------------------------------- sheet
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
// The last element focused outside any dialog: an autoFocus field inside a sheet takes focus before the sheet's
// effect runs, so the effect can't read the trigger from document.activeElement (0044a, Add friend).
let lastFocusOutside: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (el instanceof HTMLElement && !el.closest("[role=dialog]")) lastFocusOutside = el;
  }, true);
}
/** Modal focus for dialogs (0044a, 0150): moves focus into `panel` when `open`, keeps Tab inside it, runs `onEscape`
 *  on Escape (omit it for dialogs that can't be dismissed), and gives focus back to the trigger on close. */
export function useModalFocus(open: boolean, panel: RefObject<HTMLElement | null>, onEscape?: () => void) {
  // Callers pass inline callbacks; a ref keeps the effect (and the focus moves) to open/close only.
  const esc = useRef(onEscape);
  useEffect(() => { esc.current = onEscape; }, [onEscape]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // With one sheet on top of another, only the top one answers.
      const dialog = panel.current?.closest("[role=dialog]"), all = document.querySelectorAll("[role=dialog]");
      if (dialog && all.length > 1 && all[all.length - 1] !== dialog) return;
      if (e.key === "Escape") { esc.current?.(); return; }
      // Keep Tab inside the sheet (0044a).
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); panel.current.focus(); return; }
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
      else if (!panel.current.contains(at)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    // Move focus into the dialog, and give it back to the trigger on close (0044a).
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const trigger = active && active !== document.body && !active.closest("[role=dialog]") ? active : lastFocusOutside;
    const t = setTimeout(() => { if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true }); }, 30);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, panel]);
}

/** Full-screen overlays above the app (tour, age gate) make the app behind them inert, so neither Tab nor
 *  VoiceOver can reach it (0150). Counted, so two overlays at once don't release each other. */
let inertHolds = 0;
export function useInertApp(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const set = (on: boolean) => document.querySelectorAll<HTMLElement>("[data-app-bg]").forEach((el) => { el.inert = on; });
    inertHolds++; set(true);
    return () => { inertHolds--; if (!inertHolds) set(false); };
  }, [active]);
}

const noSubscribe = () => () => {};

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  // Rendered on <body>: a sheet opened from inside another would otherwise be positioned against that one's transform.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  // Only the handle and title bar drag to close, so long content scrolls by touch.
  const drag = useDragControls();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(open, panel, onClose);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal aria-labelledby={titleId}>
          <motion.div className="absolute inset-0 bg-[#23263a]/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={panel} tabIndex={-1}
            className="relative max-h-[90dvh] w-full max-w-[480px] overflow-y-auto overscroll-contain rounded-t-[28px] text-ink outline-none border-t border-line bg-surface px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 420, damping: 40 }}
            drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 120) onClose(); }}
          >
            <div className="-mx-5 -mt-3 touch-none px-5 pt-3" onPointerDown={(e) => drag.start(e)}>
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink/20" />
            <div className="mb-5 flex items-center justify-between">
              <h2 id={titleId} className="num text-[22px] font-bold uppercase tracking-wide">{title}</h2>
              <IconButton name="close" label="Close" onClick={onClose} />
            </div>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// ---------------------------------------------------------------- toast
type ToastAction = { label: string; onPress: () => void; ariaLabel?: string };
type ToastItem = { id: number; text: string; action?: ToastAction; ms: number; bell?: boolean };
let pushToast: ((t: ToastItem) => void) | null = null;
let editToast: ((id: number, t: string) => void) | null = null;
let toastSeq = 0;
/** Shows a toast and returns its id (for updateToast). Toasts show one at a time (0111).
 *  An action (0137, e.g. Undo) keeps it up for 10 s, paused while focused or hovered (0146); a newer action toast replaces an older one. */
export function toast(text: string, opts: { action?: ToastAction; ms?: number; /** An arriving request: bell icon, and it waits behind an Undo instead of replacing it. */ bell?: boolean; onGone?: () => void } = {}): number {
  const id = ++toastSeq;
  if (!pushToast) { opts.onGone?.(); return id; }
  liveToasts.set(id, opts.onGone);
  pushToast({ id, text, bell: opts.bell, action: opts.action, ms: opts.ms ?? (opts.action ? ACTION_MS : TOAST_MS) });
  return id;
}
/** A toast left the screen or the queue (timeout, replaced, dropped or tapped): run its onGone once (0144). */
function toastGone(id: number) {
  const f = liveToasts.get(id);
  if (!liveToasts.delete(id)) return;
  f?.();
}
/** Rewrites a toast that's still showing or queued. Returns false if it's already gone. */
export function updateToast(id: number, text: string): boolean {
  if (!liveToasts.has(id)) return false;
  editToast?.(id, text);
  return true;
}
const liveToasts = new Map<number, (() => void) | undefined>();
const TOAST_MS = 2500;
const ACTION_MS = 10000; // long enough to reach Undo with VoiceOver or Tab (0146)
/** Waiting toasts beyond this are dropped oldest first, so a burst of quick logs can't build a backlog. */
const TOAST_QUEUE = 2;
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const head = items[0];
  useEffect(() => {
    pushToast = (t) => {
      setItems((s) => {
        // Undo only ever applies to the newest log: drop older action toasts, even the one on screen.
        const kept = t.action && !t.bell ? s.filter((x) => { if (x.action) toastGone(x.id); return !x.action; }) : s;
        const next = [...kept, t];
        while (next.length > TOAST_QUEUE + 1) { const [gone] = next.splice(1, 1); toastGone(gone.id); }
        return next;
      });
    };
    editToast = (id, text) => setItems((s) => s.map((x) => (x.id === id ? { ...x, text } : x)));
    return () => { pushToast = null; editToast = null; for (const id of [...liveToasts.keys()]) toastGone(id); };
  }, []);
  // Only the first toast is on screen; the next waits until it times out.
  const headId = head?.id, headMs = head?.ms;
  // Focus or the pointer on a toast pauses its timer, which then finishes the time that was left (0146, WCAG 2.2.1).
  const [pausedId, setPausedId] = useState<number | null>(null);
  const paused = headId != null && pausedId === headId;
  const left = useRef<{ id: number; ms: number } | null>(null);
  useEffect(() => {
    if (headId == null || headMs == null || paused) return;
    if (left.current?.id !== headId) left.current = { id: headId, ms: headMs };
    const start = Date.now(), slot = left.current;
    const t = setTimeout(() => { toastGone(headId); setItems((s) => s.filter((x) => x.id !== headId)); }, slot.ms);
    return () => { clearTimeout(t); slot.ms = Math.max(1500, slot.ms - (Date.now() - start)); };
  }, [headId, headMs, paused]);
  const dismiss = (id: number) => { toastGone(id); setItems((s) => s.filter((x) => x.id !== id)); };
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),12px)] z-[110] flex flex-col items-center gap-2 px-4">
      <AnimatePresence mode="popLayout">
        {items.slice(0, 1).map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: -16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16 }}
            onFocus={() => setPausedId(t.id)} onBlur={() => setPausedId(null)}
            onPointerEnter={() => setPausedId(t.id)} onPointerLeave={() => setPausedId(null)}
            className={`flex max-w-full items-center gap-2 rounded-full border border-line bg-surface-3/95 py-2.5 text-[0.875rem] font-medium shadow-2xl backdrop-blur ${t.action ? "pointer-events-auto pl-4 pr-1.5" : "px-4"}`}>
            {t.bell ? <Icon name="bell" size={16} className="shrink-0" /> : /couldn|can't|cannot|error|failed|try again|invalid|not allowed|too many|blocked|isn't|wasn't|unable/i.test(t.text)
              ? <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-bad" />
              : <Moji name="check" size={18} />}{t.bell ? <span className="min-w-0 truncate">{t.text}</span> : t.text}
            {t.action && (
              <button type="button" aria-label={t.action.ariaLabel ?? t.action.label}
                onClick={() => { const a = t.action!; dismiss(t.id); a.onPress(); }}
                className="-my-2.5 ml-1 min-h-11 min-w-11 rounded-full px-3 font-semibold text-hydro active:opacity-60">{t.action.label}</button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** In-app haptic (works on iPhone too via the system switch tick). */
/** Success pattern for the goal-hit moment: native success notification, else a vibrate pattern (0025). */
export function hapticSuccess() {
  if (isNative()) { void nativeSuccessHaptic(); return; }
  hapticImpl([12, 60, 20]);
}

export function haptic(ms: number | number[] = 12) {
  if (isNative()) { void nativeHaptic(Array.isArray(ms) ? Math.max(...ms) : ms); return; }
  hapticImpl(ms);
}

/** Copy text and flash a "Copied" state for ~1.6 s. Returns [copied, copy]; copy resolves true on success. */
export function useCopied(ms = 1600): [boolean, (text: string) => Promise<boolean>] {
  const [copied, setCopied] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); } catch { return false; }
    haptic(10);
    setCopied(true);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(false), ms);
    return true;
  };
  return [copied, copy];
}

/** In-button swap: the label crossfades to a drawn check + "Copied" in the same spot (no layout shift), then back. */
export function CopyFlash({ copied, children, label = "Copied" }: { copied: boolean; children: ReactNode; label?: string }) {
  const reduce = useReducedMotion();
  const fade = { duration: reduce ? 0 : 0.2, ease: [0.25, 0.1, 0.25, 1] as const };
  return (
    <span className="inline-grid place-items-center" aria-live="polite">
      <motion.span className="col-start-1 row-start-1 inline-flex items-center gap-1.5" aria-hidden={copied}
        animate={{ opacity: copied ? 0 : 1, scale: copied ? 0.96 : 1 }} transition={fade}>
        {children}
      </motion.span>
      <motion.span className="pointer-events-none col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap" aria-hidden={!copied}
        initial={false} animate={{ opacity: copied ? 1 : 0, scale: copied ? 1 : 0.96 }} transition={fade}>
        <svg aria-hidden viewBox="0 0 20 20" width={16} height={16} className="shrink-0">
          <circle cx="10" cy="10" r="9" fill="var(--good)" />
          <motion.path d="M6 10.4l2.7 2.7L14.2 7.3" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
            initial={false} animate={{ pathLength: copied ? 1 : 0 }} transition={{ duration: reduce || !copied ? 0 : 0.3, delay: reduce ? 0 : 0.08, ease: "easeOut" }} />
        </svg>
        {copied && <span className="sr-only">{label}</span>}
        <span aria-hidden>{label}</span>
      </motion.span>
    </span>
  );
}
