"use client";

import { useBottles } from "@/components/bottles";
import { fetchBottles, primaryOf } from "@/lib/bottles";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DRINKS, DrinkType, drinkFactor, drinkInfo, errorText, fetchSettings, FavoriteDrink, fmtOz, logWater, saveSettings, Settings } from "@/lib/tally";
import { Button, haptic, Icon, Label, Notice, PageHeader, SectionHeader, Toggle, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

const PRESETS = [8, 12, 16.9, 20, 32];

export default function LogPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [amount, setAmount] = useState(0);
  const [name, setName] = useState("");
  const [electrolytes, setElectrolytes] = useState(false);
  const [drink, setDrink] = useState<DrinkType>("water");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const bottles = useBottles();
  const [editOz, setEditOz] = useState(false);

  useEffect(() => {
    fetchSettings()
      .then(async (s) => { setSettings(s); const p = primaryOf(await fetchBottles().catch(() => [])); setAmount(p?.size_oz ?? s.bottle_size_oz); setName(p?.name ?? "My bottle"); })
      .catch((e) => setError(errorText(e)));
  }, []);

  function set(v: number, label = "") {
    setAmount(Math.max(0, Math.min(128, Math.round(v * 10) / 10)));
    setName(label);
    haptic(6);
  }

  async function submit() {
    setSaving(true);
    setError("");
    try {
      const label = drink === "water" ? name || undefined : DRINKS.find((d) => d.type === drink)!.label;
      const r = await logWater(amount, { bottleName: label, electrolytes: electrolytes && drink === "water", drinkType: drink });
      haptic(20);
      const oz = fmtOz(amount * drinkFactor(drink), 1);
      toast(r.queued ? `+${oz} oz saved offline` : `+${oz} oz logged`);
      router.push("/");
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  async function updateFavorites(list: FavoriteDrink[]) {
    if (!settings) return;
    const prev = settings;
    setSettings({ ...settings, favorite_drinks: list });
    try {
      await saveSettings({ favorite_drinks: list });
    } catch (e) {
      setSettings(prev);
      setError(errorText(e));
    }
  }

  // Saved amounts live in tracker_settings.favorite_drinks and show up in the ounce bar.
  const favs = settings?.favorite_drinks ?? [];
  const savedOz = new Set(favs.map((f) => Math.round(f.amountOz * 10) / 10));
  const ozBar = [...new Set([...PRESETS, ...savedOz])].sort((a, b) => a - b);
  const canSave = amount > 0 && !ozBar.includes(amount) && favs.length < 12;

  async function saveAmount() {
    if (!settings || !canSave) return;
    await updateFavorites([...favs, { key: `${Date.now()}`, name: `${fmtOz(amount, 1)} oz`, amountOz: amount }]);
    haptic(); toast(`${fmtOz(amount, 1)} oz saved to your amounts`);
  }


  return (
    <div className="flex min-h-[calc(100dvh-120px)] flex-col">
      <PageHeader title="Log a drink" subtitle="Manual entry" />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}

      <section className="mt-6 flex items-center justify-between">
        <button type="button" aria-label="Decrease" onClick={() => set(amount - 1, name)} className="grid h-16 w-16 place-items-center rounded-full bg-surface-2 active:scale-95"><Icon name="minus" size={26} /></button>
        <div className="text-center">
          <p className="num text-[96px] font-bold leading-[0.85]">{fmtOz(amount, 1)}</p>
          <Label className="mt-2">Ounces{name ? ` · ${name}` : ""}</Label>
        </div>
        <button type="button" aria-label="Increase" onClick={() => set(amount + 1, name)} className="grid h-16 w-16 place-items-center rounded-full bg-surface-2 active:scale-95"><Icon name="plus" size={26} /></button>
      </section>

      <input
        type="range" min={0} max={64} step={1} value={Math.min(64, amount)} aria-label="Amount in ounces"
        onChange={(e) => set(Number(e.target.value), name)}
        className="mt-8 w-full accent-[var(--hydro)]"
      />

      <div className="no-scrollbar -mx-5 mt-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pt-1.5">
        {ozBar.map((p) => {
          const saved = savedOz.has(p) && !PRESETS.includes(p);
          const on = amount === p && !name;
          return (
            <button key={p} type="button"
              onClick={() => (editOz && saved ? updateFavorites(favs.filter((f) => Math.round(f.amountOz * 10) / 10 !== p)) : set(p))}
              className={`num relative flex h-12 w-[60px] shrink-0 snap-start flex-col items-center justify-center rounded-[14px] border transition active:scale-95 ${on ? "border-white bg-white text-black" : saved ? "border-hydro/40 bg-hydro/[0.08] text-ink" : "border-line bg-surface-2 text-ink"}`}>
              <span className="text-[17px] font-bold leading-none">{fmtOz(p, 1)}</span>
              <span className={`text-[10px] font-semibold ${on ? "text-black/60" : "text-ink-3"}`}>oz</span>
              {editOz && saved && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-bad text-white"><Icon name="close" size={11} /></span>}
            </button>
          );
        })}
        {canSave && (
          <button type="button" onClick={saveAmount}
            className="flex h-12 shrink-0 items-center gap-1 rounded-[14px] border border-dashed border-white/25 px-3 text-[13px] font-semibold text-ink-2 active:scale-95">
            <Icon name="plus" size={14} /> Save {fmtOz(amount, 1)}
          </button>
        )}
        {savedOz.size > 0 && (
          <button type="button" onClick={() => setEditOz((v) => !v)}
            className="flex h-12 shrink-0 items-center rounded-[14px] px-3 text-[12px] font-semibold uppercase tracking-wide text-hydro">{editOz ? "Done" : "Edit"}</button>
        )}
      </div>
      <div className="no-scrollbar -mx-5 mt-3 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5">
        {settings && (bottles?.length ? [...bottles].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)) : [{ id: "default", name: "My bottle", size_oz: settings.bottle_size_oz }]).map((b) => (
          <Chip key={b.id} active={amount === b.size_oz && name === b.name} onClick={() => set(b.size_oz, b.name)}>
            <Moji name="bottle" size={18} /> {b.name} · {fmtOz(b.size_oz)}
          </Chip>
        ))}
      </div>

      <SectionHeader title="Drink" action={drink !== "water" ? <span className="text-[12px] text-ink-3">Counts {fmtOz(amount * drinkFactor(drink), 1)} oz</span> : undefined} />
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {DRINKS.map((d) => (
          <button key={d.type} type="button" onClick={() => { setDrink(d.type); haptic(6); }}
            className={`h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition ${drink === d.type ? "bg-white text-black" : "border border-line bg-surface-2 text-ink-2"}`}>
            {d.label}
          </button>
        ))}
      </div>
      {drink !== "water" && (
        <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-2">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: drinkInfo(drink).group === "caffeine" ? "#F5A524" : drinkInfo(drink).group === "other" ? "#A78BFA" : "var(--hydro)" }} />
          {drinkInfo(drink).note}
        </p>
      )}

      {drink === "water" && <div className="mt-6 flex items-center justify-between rounded-[20px] border border-line bg-surface px-4 py-3.5">
        <span className="flex items-center gap-3">
          <Moji name="bolt" size={32} />
          <span><span className="block text-[15px] font-medium">Electrolytes</span><span className="block text-[13px] text-ink-3">Mixed into your water</span></span>
        </span>
        <Toggle checked={electrolytes} onChange={setElectrolytes} label="Electrolytes" />
      </div>}

      <div className="sticky bottom-[calc(92px+env(safe-area-inset-bottom))] mt-auto pt-6">
        <Button variant="primary" size="lg" className="w-full" disabled={!amount || !settings} loading={saving} onClick={submit}>
          Log {fmtOz(amount, 1)} oz{drink !== "water" ? ` ${DRINKS.find((d) => d.type === drink)!.label.toLowerCase()}` : ""}
        </Button>
      </div>

    </div>
  );
}

function Chip({ children, active, onClick, dashed }: { children: React.ReactNode; active?: boolean; onClick: () => void; dashed?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={`num flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[15px] font-semibold transition active:scale-95 ${active ? "border-white bg-white text-black" : dashed ? "border-dashed border-white/25 text-ink-2" : "border-line bg-surface-2 text-ink"}`}>
      {children}
    </button>
  );
}
