"use client";
import { useRef, useState } from "react";
import { DRINKS, PICKABLE_DRINKS, type DrinkType, drinkInfo, fmtOz } from "@/lib/tally";
import { Button, Icon, Sheet } from "@/components/ui";

export type Shortcut = { oz: number; drink: DrinkType };
const KEY = "fathom.shortcuts.v1";
const DEFAULT: Shortcut[] = [{ oz: 8, drink: "water" }];
const SIZES = [4, 8, 12, 16, 20, 24];

function read(): Shortcut[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(v) && v.length && v.length <= 2) return v.filter((s) => s.oz > 0 && s.oz <= 64 && DRINKS.some((d) => d.type === s.drink));
  } catch {}
  return DEFAULT;
}

export function useShortcuts() {
  const [list, setList] = useState<Shortcut[]>(read); // signed-in pages only render in the browser
  const save = (next: Shortcut[]) => { setList(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {} };
  return [list, save] as const;
}

export const shortcutLabel = (s: Shortcut) => `${drinkInfo(s.drink).emoji} ` + (s.drink === "water" ? `+${fmtOz(s.oz)} oz` : `+${fmtOz(s.oz)} ${drinkInfo(s.drink).label}`);

/** Tap to log; press and hold to customize. */
export function useLongPress(onLong: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const clear = () => { if (t.current) clearTimeout(t.current); t.current = null; };
  return {
    fired,
    handlers: {
      onPointerDown: () => { fired.current = false; clear(); t.current = setTimeout(() => { fired.current = true; onLong(); }, 500); },
      onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

export function ShortcutSheet({ open, onClose, list, onSave }: { open: boolean; onClose: () => void; list: Shortcut[]; onSave: (l: Shortcut[]) => void }) {
  const [draft, setDraft] = useState<Shortcut[]>(list);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) { setPrevOpen(open); if (open) setDraft(list); }
  const set = (i: number, p: Partial<Shortcut>) => setDraft((d) => d.map((s, j) => (j === i ? { ...s, ...p } : s)));

  return (
    <Sheet open={open} onClose={onClose} title="Quick buttons">
      <p className="-mt-2 mb-4 text-[0.875rem] text-ink-2">Pick the drinks you log most. Your bottle button stays first.</p>
      <div className="space-y-4">
        {draft.map((s, i) => (
          <div key={i} className="rounded-[18px] border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[0.9375rem] font-semibold">{shortcutLabel(s)}</p>
              {draft.length > 1 && <button type="button" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className="text-[0.8125rem] font-semibold text-ink-3">Remove</button>}
            </div>
            <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {PICKABLE_DRINKS.map((d) => (
                <button key={d.type} type="button" onClick={() => set(i, { drink: d.type })} aria-pressed={s.drink === d.type}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[0.8125rem] font-semibold ${s.drink === d.type ? "bg-ink text-white" : "bg-surface-2 text-ink-2"}`}><span aria-hidden className="mr-1">{d.emoji}</span>{d.label}</button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {SIZES.map((oz) => (
                <button key={oz} type="button" onClick={() => set(i, { oz })} aria-pressed={s.oz === oz}
                  className={`num rounded-full py-1.5 text-[0.8125rem] font-semibold ${s.oz === oz ? "bg-hydro text-white" : "bg-surface-2 text-ink-2"}`}>{oz}</button>
              ))}
            </div>
          </div>
        ))}
        {draft.length < 2 && (
          <button type="button" onClick={() => setDraft((d) => [...d, { oz: 8, drink: "coffee" }])}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[18px] border border-dashed border-line text-[0.9375rem] font-semibold text-ink-2">
            <Icon name="plus" size={16} /> Add a button
          </button>
        )}
      </div>
      <Button variant="hydro" size="lg" className="mt-5 w-full" onClick={() => { onSave(draft); onClose(); }}>Save</Button>
    </Sheet>
  );
}
