"use client";

import { useState } from "react";
import { errorText, saveSettings } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Button, Field, haptic, Notice, Sheet } from "@/components/ui";

// Common bottle sizes (oz). 16.9 oz water bottles are stored as 17 (whole ounces).
export const BOTTLE_PRESETS = [17, 20, 24, 25, 32, 40];

/** Chips for common sizes plus a custom field. Controlled. */
export function BottleSizePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number(value);
  const custom = value !== "" && !BOTTLE_PRESETS.includes(n);
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {BOTTLE_PRESETS.map((p) => (
          <button key={p} type="button" onClick={() => { onChange(String(p)); haptic(6); }}
            className={`flex h-14 flex-col items-center justify-center rounded-[14px] border transition ${n === p ? "border-hydro bg-hydro/10 text-ink" : "border-line bg-surface-2 text-ink-2"}`}>
            <span className="num text-[20px] font-bold leading-none">{p === 17 ? "16.9" : p}</span>
            <span className="text-[0.6875rem] text-ink-3">oz</span>
          </button>
        ))}
      </div>
      <div className="mt-3">
        <Field label="Other size (oz)" type="number" inputMode="numeric" min={4} max={128} placeholder="e.g. 28"
          value={custom ? value : ""} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );
}

export const validBottle = (v: string) => { const n = Number(v); return Number.isFinite(n) && n >= 4 && n <= 128; };

/** Sheet to change bottle size from anywhere (Profile, Today, pairing). */
export function BottleSizeSheet({ open, onClose, current, onSaved }: { open: boolean; onClose: () => void; current: number; onSaved: (oz: number) => void }) {
  const [value, setValue] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save() {
    if (!validBottle(value)) return setErr("Enter a size between 4 and 128 oz.");
    setBusy(true); setErr("");
    try {
      const oz = Math.round(Number(value));
      await saveSettings({ bottle_size_oz: oz });
      onSaved(oz); onClose();
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Bottle size">
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-[16px] bg-surface-2 p-3">
          <Moji name="tap" size={30} />
          <p className="text-[0.875rem] text-ink-2">Each tap of your Fathom tag logs one full bottle. Got a new bottle? Update it here.</p>
        </div>
        <BottleSizePicker value={value} onChange={setValue} />
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={save}>Save {validBottle(value) ? `${Math.round(Number(value))} oz` : ""}</Button>
      </div>
    </Sheet>
  );
}
