"use client";
import { useEffect, useState } from "react";
import { SUPPLEMENTS, fetchSupplementStats, setMySupplements, supplementInfo, type SupplementStats } from "@/lib/supplements";
import { errorText } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Button, Icon, Sheet, toast } from "@/components/ui";

/** Pick the supplements you take each day. They then show on Today and on each log, ready to add to a water. */
export function SupplementsSheet({ open, onClose, value, onSaved }: { open: boolean; onClose: () => void; value: string[]; onSaved: (keys: string[]) => void }) {
  const [draft, setDraft] = useState<string[]>(value);
  const [prevOpen, setPrevOpen] = useState(open);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<SupplementStats>({});
  if (open !== prevOpen) { setPrevOpen(open); if (open) setDraft(value); }
  useEffect(() => { if (open) fetchSupplementStats().then(setStats).catch(() => {}); }, [open]);
  const tracked = value.filter((k) => stats[k]);
  const toggle = (k: string) => setDraft((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]));
  async function save() {
    setBusy(true);
    try { const keys = await setMySupplements(draft); onSaved(keys); onClose(); toast("Supplements saved"); }
    catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Supplements">
      <p className="-mt-2 mb-4 text-[0.875rem] text-ink-2">Pick what you take. You can easily log any supplement to a bottle in the app.</p>
      <div className="grid grid-cols-3 gap-2">
        {SUPPLEMENTS.map((s) => {
          const on = draft.includes(s.key);
          return (
            <button key={s.key} type="button" onClick={() => toggle(s.key)} aria-pressed={on}
              className={`relative flex flex-col items-center gap-1.5 rounded-[16px] border px-2 py-3 text-[0.8125rem] font-semibold transition active:scale-[0.97] ${on ? "border-hydro bg-hydro/10 text-ink" : "border-line bg-surface text-ink-2"}`}>
              {on && <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-hydro text-white"><Icon name="check" size={10} stroke={3} /></span>}
              <Moji name={s.moji} size={28} gray={!on} />
              {s.label}
            </button>
          );
        })}
      </div>
      {tracked.length > 0 && (
        <div className="mt-5 divide-y divide-line rounded-[16px] border border-line">
          {tracked.map((k) => { const st = stats[k]!; const label = SUPPLEMENTS.find((s) => s.key === k)?.label; return (
            <div key={k} className="flex items-center justify-between px-4 py-2.5 text-[0.8125rem]">
              <span className="font-semibold">{label}</span>
              <span className="text-ink-3">{[st.usual_minute != null && `Usually ${clock(st.usual_minute)}`, `${st.days_14} of last 14 days`].filter(Boolean).join(" · ")}</span>
            </div>); })}
        </div>
      )}
      {tracked.length > 0 && <p className="mt-2 text-[0.75rem] text-ink-3">With coach reminders on, Fathom gives you a nudge if you haven&apos;t logged one by your usual time.</p>}
      <Button variant="hydro" size="lg" className="mt-5 w-full" loading={busy} onClick={save}>Save</Button>
    </Sheet>
  );
}

/** The user's supplements as on/off chips for one drink. */
export function SupplementChips({ keys, on, onToggle, className = "" }: { keys: string[]; on: string[]; onToggle: (key: string, next: boolean) => void; className?: string }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {keys.map((k) => { const info = supplementInfo(k); if (!info) return null; const active = on.includes(k); return (
        <button key={k} type="button" aria-pressed={active} onClick={() => onToggle(k, !active)}
          className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-semibold transition active:scale-95 ${active ? "bg-hydro text-white" : "bg-surface-3 text-ink-2"}`}>
          <Moji name={info.moji} size={18} gray={!active} />{info.label}
        </button>); })}
    </div>
  );
}

const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
