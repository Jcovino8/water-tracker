"use client";

import { useBottles } from "@/components/bottles";
import { fetchBottles, primaryOf, type Bottle } from "@/lib/bottles";
import { readView, useCachedState } from "@/lib/view-cache";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { DRINKS, PICKABLE_DRINKS, DrinkType, drinkFactor, drinkInfo, errorText, fetchSettings, DEFAULT_QUICK_AMOUNTS, fmtOz, logWater, MAX_BACKDATE_MS, saveSettings, Settings } from "@/lib/tally";
import { Button, Field, haptic, Icon, Label, Notice, SectionHeader, Segmented, Sheet, toast } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { Moji } from "@/components/tallymoji";
import { SupplementChips } from "@/components/supplements";
import { DrinkFinder } from "@/components/drink-finder";
import { DEFAULT_SERVING_OZ, drinkTitle, forgetDrink, nutritionFor, readSavedDrinks, saveDrink, type DbDrink } from "@/lib/drink-db";


export default function LogPage() {
  const router = useRouter();
  const [settings, setSettings] = useCachedState<Settings | null>("log.settings", null);
  // Opens on your bottle straight away when we already know it, instead of jumping up from 0.
  const known = () => { const s = readView<Settings>("log.settings"); if (!s) return null; const p = primaryOf(readView<Bottle[]>("bottles") ?? []); return { oz: p?.size_oz ?? s.bottle_size_oz, name: p?.name ?? "My bottle" }; };
  const [amount, setAmount] = useState(() => known()?.oz ?? 0);
  const [name, setName] = useState(() => known()?.name ?? "");
  const touched = useRef(false); // a late load must not undo what you've already picked
  const [supps, setSupps] = useState<string[]>([]);
  const [drink, setDrink] = useState<DrinkType>("water");
  const [dbDrink, setDbDrink] = useState<DbDrink | null>(null);
  const [saved, setSaved] = useState<DbDrink[]>(readSavedDrinks);
  const [findOpen, setFindOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const bottles = useBottles();
  const [editOz, setEditOz] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newOz, setNewOz] = useState("");
  const [addErr, setAddErr] = useState("");
  // When: "now", a relative offset in minutes, or a custom time picked in the sheet.
  const [when, setWhen] = useState<When>({ kind: "now" });
  const [whenOpen, setWhenOpen] = useState(false);
  const [pickDay, setPickDay] = useState<"today" | "yesterday">("today");
  const [pickTime, setPickTime] = useState("");
  const [whenErr, setWhenErr] = useState("");

  useEffect(() => {
    fetchSettings()
      .then(async (s) => { setSettings(s); const p = primaryOf(await fetchBottles().catch(() => [])); if (touched.current) return; setAmount(p?.size_oz ?? s.bottle_size_oz); setName(p?.name ?? "My bottle"); })
      .catch((e) => setError(errorText(e)));
  }, [setSettings]);

  function set(v: number, label = "") {
    touched.current = true;
    setAmount(Math.max(0, Math.min(128, Math.round(v * 10) / 10)));
    setName(label);
    haptic(6);
  }

  /** A drink sets the amount to its usual serving (a 12 oz can for soda, etc.); water goes back to your bottle. */
  function pickType(t: DrinkType) {
    setDrink(t); setDbDrink(null);
    const oz = DEFAULT_SERVING_OZ[t];
    if (oz) set(oz);
    else { const p = primaryOf(bottles ?? []); set(p?.size_oz ?? settings?.bottle_size_oz ?? amount, p?.name ?? "My bottle"); }
  }
  function pickDb(d: DbDrink) {
    setDrink(d.type); setDbDrink(d); set(d.servingOz);
    setSaved(saveDrink(d));
  }

  async function submit() {
    setSaving(true);
    setError("");
    try {
      const label = dbDrink ? drinkTitle(dbDrink) : drink === "water" ? name || undefined : DRINKS.find((d) => d.type === drink)!.label;
      const at = whenDate(when);
      const r = await logWater(amount, { bottleName: label, supplements: supps, drinkType: drink, via: "log_screen", at, nutrition: dbDrink ? nutritionFor(dbDrink, amount) : undefined });
      haptic(20);
      const oz = fmtOz(amount * drinkFactor(drink), 1);
      const forDay = at && dayOffset(at) === 1 ? " for yesterday" : at && dayOffset(at) > 1 ? ` for ${at.toLocaleDateString("en-US", { weekday: "long" })}` : "";
      toast(r.queued ? `+${oz} oz saved offline${forDay}` : `+${oz} oz logged${forDay}`);
      router.push("/");
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  function openPicker() {
    const base = whenDate(when) ?? new Date();
    setPickDay(dayOffset(base) >= 1 ? "yesterday" : "today");
    setPickTime(`${String(base.getHours()).padStart(2, "0")}:${String(base.getMinutes()).padStart(2, "0")}`);
    setWhenErr(""); setWhenOpen(true);
  }

  // From the day-1 first-sip card (0138): start on Earlier, with the time sheet open at an hour ago.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("when") !== "earlier") return;
    const t = setTimeout(() => {
      const base = new Date(Date.now() - 3600_000);
      setPickDay(dayOffset(base) >= 1 ? "yesterday" : "today");
      setPickTime(`${String(base.getHours()).padStart(2, "0")}:${String(base.getMinutes()).padStart(2, "0")}`);
      setWhenErr(""); setWhenOpen(true);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function applyPicker() {
    const [h, m] = pickTime.split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return setWhenErr("Pick a time.");
    const at = new Date(); at.setHours(h, m, 0, 0);
    if (pickDay === "yesterday") at.setDate(at.getDate() - 1);
    if (at.getTime() > Date.now() + 60_000) return setWhenErr("That time hasn't happened yet.");
    if (at.getTime() < Date.now() - MAX_BACKDATE_MS) return setWhenErr("Logs can go back up to 3 days.");
    setWhen(Date.now() - at.getTime() < 60_000 ? { kind: "now" } : { kind: "custom", at });
    setWhenOpen(false); haptic(6);
  }

  const atLabel = when.kind === "custom" ? whenLabel(when.at) : "";
  const amounts = settings?.quick_amounts ?? DEFAULT_QUICK_AMOUNTS;
  const missingDefaults = DEFAULT_QUICK_AMOUNTS.filter((v) => !amounts.includes(v));

  async function updateAmounts(list: number[]) {
    if (!settings) return;
    const prev = settings;
    const next = [...new Set(list.map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b).slice(0, 16);
    setSettings({ ...settings, quick_amounts: next });
    try { await saveSettings({ quick_amounts: next }); }
    catch (e) { setSettings(prev); setError(errorText(e)); }
  }

  async function addAmount() {
    const v = Math.round(Number(newOz) * 10) / 10;
    if (!(v >= 1 && v <= 128)) return setAddErr("Enter an amount between 1 and 128 oz.");
    if (amounts.includes(v)) { set(v); setAddOpen(false); return; }
    if (amounts.length >= 16) return setAddErr("You can keep up to 16 amounts. Remove one first.");
    await updateAmounts([...amounts, v]);
    set(v); setAddOpen(false); haptic(); toast(`${fmtOz(v, 1)} oz added`);
  }

  return (
    <div className="flex min-h-[calc(100dvh-120px)] flex-col">
      <AppHeader title="Log a drink" subtitle="Manual entry" />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}

      <section data-tour="log" className="mt-6 flex items-center justify-between">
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

      <ScrollRow sel={`${amount}|${name}|${editOz}`} className="mt-5 snap-x pt-1.5">
        {amounts.map((p) => {
          const on = amount === p && !name;
          return (
            <button key={p} type="button" data-on={on && !editOz} aria-label={editOz ? `Remove ${fmtOz(p, 1)} oz` : `${fmtOz(p, 1)} oz`}
              onClick={() => (editOz ? updateAmounts(amounts.filter((v) => v !== p)) : set(p))}
              className={`num relative flex h-12 w-[60px] shrink-0 snap-start flex-col items-center justify-center rounded-[14px] border transition active:scale-95 ${on && !editOz ? "border-ink bg-ink text-white" : "border-line bg-surface-2 text-ink"}`}>
              <span className="text-[1.0625rem] font-bold leading-none">{fmtOz(p, 1)}</span>
              <span className={`text-[0.625rem] font-semibold ${on && !editOz ? "text-white/80" : "text-ink-3"}`}>oz</span>
              {editOz && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-bad text-white"><Icon name="close" size={11} /></span>}
            </button>
          );
        })}
        {editOz && missingDefaults.length > 0 && (
          <button type="button" onClick={() => { updateAmounts([...amounts, ...missingDefaults]); toast("Default amounts restored"); }}
            className="flex h-12 shrink-0 items-center gap-1 rounded-[14px] border border-hydro/40 bg-hydro/[0.08] px-3 text-[0.8125rem] font-semibold text-hydro active:scale-95">
            Restore defaults
          </button>
        )}
        {!editOz && (
          <button type="button" aria-label="Add an amount" onClick={() => { setNewOz(amount && !amounts.includes(amount) ? String(amount) : ""); setAddErr(""); setAddOpen(true); }}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border border-dashed border-ink/25 text-ink-2 active:scale-95">
            <Icon name="plus" size={18} />
          </button>
        )}
        <button type="button" onClick={() => setEditOz((v) => !v)}
          className="flex h-12 shrink-0 items-center rounded-[14px] px-3 text-[0.75rem] font-semibold uppercase tracking-wide text-hydro">{editOz ? "Done" : "Edit"}</button>
      </ScrollRow>
      <ScrollRow sel={`${amount}|${name}`} className="mt-3 snap-x">
        {settings && (bottles?.length ? [...bottles].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)) : [{ id: "default", name: "My bottle", size_oz: settings.bottle_size_oz }]).map((b) => (
          <Chip key={b.id} active={amount === b.size_oz && name === b.name} onClick={() => set(b.size_oz, b.name)}>
            <Moji name="bottle" size={18} /> {b.name} · {fmtOz(b.size_oz)}
          </Chip>
        ))}
      </ScrollRow>

      <SectionHeader title="Drink" action={drink !== "water" ? <span className="text-[0.75rem] text-ink-3">Counts {fmtOz(amount * drinkFactor(drink), 1)} oz</span> : undefined} />
      <div className="grid grid-cols-3 gap-2">
        {PICKABLE_DRINKS.map((d) => {
          const on = !dbDrink && drink === d.type;
          return (
            <button key={d.type} type="button" aria-pressed={on} onClick={() => pickType(d.type)}
              className={`flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[16px] border px-1.5 py-2.5 text-[0.8125rem] font-semibold transition active:scale-[0.97] ${on ? "border-hydro bg-hydro/10 text-ink" : "border-line bg-surface text-ink-2"}`}>
              <span aria-hidden className="text-[1.5rem] leading-none">{d.emoji}</span>{d.label}
            </button>
          );
        })}
        {saved.map((d) => {
          const on = dbDrink?.code === d.code;
          return (
            <button key={d.code} type="button" aria-pressed={on} onClick={() => pickDb(d)} aria-label={`${drinkTitle(d)}, ${fmtOz(d.servingOz)} oz`}
              className={`flex min-h-[72px] min-w-0 flex-col items-center justify-center gap-1 rounded-[16px] border px-1.5 py-2.5 text-[0.75rem] font-semibold transition active:scale-[0.97] ${on ? "border-hydro bg-hydro/10 text-ink" : "border-line bg-surface text-ink-2"}`}>
              <span aria-hidden className="text-[1.5rem] leading-none">{drinkInfo(d.type).emoji}</span>
              <span className="line-clamp-2 w-full text-center leading-tight">{drinkTitle(d)}</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setFindOpen(true)}
          className="flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[16px] border border-dashed border-ink/25 px-1.5 py-2.5 text-[0.8125rem] font-semibold text-hydro active:scale-[0.97]">
          <Icon name="search" size={20} /> Look up
        </button>
      </div>
      {dbDrink ? (
        <p className="mt-3 flex items-start gap-2 text-[0.8125rem] text-ink-2">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: "#A78BFA" }} />
          <span>{(() => { const n = nutritionFor(dbDrink, amount); const bits = [n.sugar_g != null && `${fmtOz(n.sugar_g)} g sugar`, n.caffeine_mg != null && `${Math.round(n.caffeine_mg)} mg caffeine`, n.sodium_mg != null && `${Math.round(n.sodium_mg)} mg sodium`].filter(Boolean); return bits.length ? `${bits.join(" · ")} in ${fmtOz(amount, 1)} oz.` : "No nutrition listed for this drink."; })()} Lots of sugar in a day nudges your goal up a little.</span>
        </p>
      ) : drink !== "water" && (
        <p className="mt-3 flex items-start gap-2 text-[0.8125rem] text-ink-2">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: drinkInfo(drink).group === "caffeine" ? "#F5A524" : drinkInfo(drink).group === "other" ? "#A78BFA" : "var(--hydro)" }} />
          {drinkInfo(drink).note}
        </p>
      )}

      <SectionHeader title="When" />
      <ScrollRow sel={when.kind === "custom" ? when.at.getTime() : when.kind === "ago" ? when.min : 0}>
        {([["Now", 0], ["30 min ago", 30], ["1 hr ago", 60]] as const).map(([l, min]) => {
          const on = min === 0 ? when.kind === "now" : when.kind === "ago" && when.min === min;
          return (
            <button key={l} type="button" aria-pressed={on} data-on={on} onClick={() => { setWhen(min === 0 ? { kind: "now" } : { kind: "ago", min }); haptic(6); }}
              className={`h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-medium transition ${on ? "bg-ink text-white" : "border border-line bg-surface-2 text-ink-2"}`}>
              {l}
            </button>
          );
        })}
        <button type="button" aria-pressed={when.kind === "custom"} data-on={when.kind === "custom"} onClick={openPicker}
          className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-medium transition ${when.kind === "custom" ? "bg-ink text-white" : "border border-line bg-surface-2 text-ink-2"}`}>
          <Icon name="clock" size={14} /> {when.kind === "custom" ? whenLabel(when.at, true) : "Earlier"}
        </button>
      </ScrollRow>

      {!!settings?.supplements.length && <>
        <SectionHeader title="Supplements" />
        <SupplementChips keys={settings.supplements} on={supps} onToggle={(k, next) => { setSupps((s) => (next ? [...s, k] : s.filter((x) => x !== k))); haptic(6); }} />
      </>}

      <div className="sticky bottom-[calc(92px+env(safe-area-inset-bottom))] mt-auto pt-6">
        <Button variant="primary" size="lg" className="w-full" disabled={!amount || !settings} loading={saving} onClick={submit}>
          Log {fmtOz(amount, 1)} oz{dbDrink ? ` ${drinkTitle(dbDrink)}` : drink !== "water" ? ` ${DRINKS.find((d) => d.type === drink)!.label.toLowerCase()}` : ""}{when.kind === "ago" ? ` · ${when.min < 60 ? `${when.min} min` : `${when.min / 60} hr`} ago` : when.kind === "custom" ? ` · ${atLabel}` : ""}
        </Button>
      </div>

      <Sheet open={whenOpen} onClose={() => setWhenOpen(false)} title="When did you drink it?">
        <form noValidate onSubmit={(e) => { e.preventDefault(); applyPicker(); }} className="space-y-4">
          <Segmented label="Day" value={pickDay} onChange={(v) => { setPickDay(v); setWhenErr(""); }} options={[{ value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }]} />
          <Field label="Time" type="time" value={pickTime} onChange={(e) => { setPickTime(e.target.value); setWhenErr(""); }} />
          {whenErr && <Notice>{whenErr}</Notice>}
          <Button type="submit" size="lg" className="w-full" disabled={!pickTime}>Done</Button>
          {when.kind !== "now" && (
            <button type="button" onClick={() => { setWhen({ kind: "now" }); setWhenOpen(false); }} className="w-full text-center text-[0.875rem] font-semibold text-hydro">Log it as now instead</button>
          )}
        </form>
      </Sheet>

      <DrinkFinder open={findOpen} onClose={() => setFindOpen(false)} saved={saved}
        onPick={(d) => { setFindOpen(false); pickDb(d); }}
        onForget={(code) => { setSaved(forgetDrink(code)); if (dbDrink?.code === code) pickType("water"); }} />

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="Add an amount">
        <form noValidate onSubmit={(e) => { e.preventDefault(); addAmount(); }} className="space-y-4">
          <Field label="Ounces" type="number" inputMode="decimal" step="0.1" min={1} max={128} placeholder="e.g. 14" value={newOz} onChange={(e) => setNewOz(e.target.value)} autoFocus />
          {addErr && <Notice>{addErr}</Notice>}
          <Button type="submit" size="lg" className="w-full" disabled={!newOz}>Add {newOz ? `${newOz} oz` : ""}</Button>
          {missingDefaults.length > 0 && (
            <button type="button" onClick={() => { updateAmounts([...amounts, ...missingDefaults]); setAddOpen(false); toast("Default amounts restored"); }}
              className="w-full text-center text-[0.875rem] font-semibold text-hydro">Restore default amounts ({missingDefaults.map((v) => fmtOz(v, 1)).join(", ")} oz)</button>
          )}
        </form>
      </Sheet>
    </div>
  );
}

type When = { kind: "now" } | { kind: "ago"; min: number } | { kind: "custom"; at: Date };
/** The moment to stamp the log with, or undefined for "now". */
function whenDate(w: When): Date | undefined {
  if (w.kind === "ago") return new Date(Date.now() - w.min * 60_000);
  if (w.kind === "custom") return w.at;
  return undefined;
}
/** Whole calendar days between a moment and today (0 = today). */
function dayOffset(d: Date) {
  const a = new Date(d); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}
function whenLabel(d: Date, short = false) {
  const t = d.toLocaleTimeString("en-US", d.getMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" });
  const off = dayOffset(d);
  return off === 0 ? t : off === 1 ? `${short ? "Yest." : "Yesterday"} ${t}` : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${t}`;
}

/** Horizontal chip row: right-edge fade while more is off-screen, keeps the selected chip (data-on) in view (0036). */
function ScrollRow({ sel, className = "", children }: { sel: unknown; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const still = useReducedMotion();
  const check = useCallback(() => {
    const el = ref.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [check, children]);
  const first = useRef(true);
  useEffect(() => {
    const on = ref.current?.querySelector<HTMLElement>('[data-on="true"]');
    // Instant on first paint, smooth after; never move the page vertically.
    if (on) on.scrollIntoView({ inline: "nearest", block: "nearest", behavior: still || first.current ? "auto" : "smooth" });
    first.current = false;
  }, [sel, still]);
  const mask = more ? "linear-gradient(to right, #000 calc(100% - 28px), transparent)" : undefined;
  return (
    <div ref={ref} onScroll={check} style={{ maskImage: mask, WebkitMaskImage: mask }}
      className={`no-scrollbar -mx-5 flex scroll-px-5 gap-2 overflow-x-auto px-5 ${className}`}>
      {children}
    </div>
  );
}

function Chip({ children, active, onClick, dashed }: { children: React.ReactNode; active?: boolean; onClick: () => void; dashed?: boolean }) {
  return (
    <button type="button" data-on={!!active} onClick={onClick}
      className={`num flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[15px] font-semibold transition active:scale-95 ${active ? "border-ink bg-ink text-white" : dashed ? "border-dashed border-ink/25 text-ink-2" : "border-line bg-surface-2 text-ink"}`}>
      {children}
    </button>
  );
}
