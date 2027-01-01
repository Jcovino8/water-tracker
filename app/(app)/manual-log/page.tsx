"use client";

import { useBottles } from "@/components/bottles";
import { fetchBottles, primaryOf, type Bottle } from "@/lib/bottles";
import { readView, useCachedState } from "@/lib/view-cache";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { DRINKS, PICKABLE_DRINKS, DrinkType, drinkFactor, drinkInfo, errorText, fetchSettings, DEFAULT_QUICK_AMOUNTS, fmtOz, logWater, MAX_BACKDATE_MS, saveSettings, Settings } from "@/lib/tally";
import { Button, Field, haptic, Icon, type IconName, Label, ListRow, Notice, Segmented, Sheet, toast } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { Moji } from "@/components/tallymoji";
import { SupplementChips } from "@/components/supplements";
import { DrinkFinder } from "@/components/drink-finder";
import { DEFAULT_SERVING_OZ, drinkTitle, forgetDrink, noteRecentDrink, nutritionFor, readRecentDrinks, readSavedDrinks, saveDrink, type DbDrink } from "@/lib/drink-db";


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
  // The three drinks next to Water. Set when the screen opens, so buttons never move under your finger.
  const [slots, setSlots] = useState<string[]>(() => firstSlots(readSavedDrinks()));
  const [findOpen, setFindOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const bottles = useBottles();
  const [sizesOpen, setSizesOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null); // the number while it's being typed
  const before = useRef({ oz: 0, name: "" });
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
    setTyped(null); // a tap on a button doesn't always close the keyboard on iOS
    setAmount(clampOz(v));
    setName(label);
    haptic(6);
  }

  const step = useCallback((d: number) => { touched.current = true; setTyped(null); setAmount((a) => clampOz(a + d)); haptic(6); }, []);

  function typeOz(raw: string) {
    const text = raw.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 5);
    setTyped(text);
    touched.current = true;
    setAmount(clampOz(Number(text) || 0));
    setName("");
  }
  /** Leaving the field empty puts back what was there. */
  function endTyping() {
    if (typed !== null && !Number(typed)) { setAmount(before.current.oz); setName(before.current.name); }
    setTyped(null);
  }

  /** A drink sets the amount to its usual serving (a 12 oz can for soda, etc.); water goes back to your bottle. */
  function pickType(t: DrinkType) {
    setDrink(t); setDbDrink(null);
    const oz = DEFAULT_SERVING_OZ[t];
    if (oz) set(oz);
    else { const p = primaryOf(bottles ?? []); set(p?.size_oz ?? settings?.bottle_size_oz ?? amount, p?.name ?? "My bottle"); }
  }
  /** Picked from More: show it in the row, taking the last spot if it isn't there yet. */
  function showInRow(key: string) {
    if (key !== "water") setSlots((l) => (l.includes(key) ? l : [...l.slice(0, 2), key]));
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
      noteRecentDrink(dbDrink?.code ?? drink);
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

  const atLabel = when.kind === "custom" ? whenLabel(when.at) : when.kind === "ago" ? agoLabel(when.min) : "";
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
    if (amounts.includes(v)) { set(v); setSizesOpen(false); return; }
    if (amounts.length >= 16) return setAddErr("You can keep up to 16 amounts. Remove one first.");
    await updateAmounts([...amounts, v]);
    set(v); setSizesOpen(false); haptic(); toast(`${fmtOz(v, 1)} oz added`);
  }

  const bottleList = !settings ? [] : bottles?.length ? [...bottles].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)) : [{ id: "default", name: "My bottle", size_oz: settings.bottle_size_oz }];
  const note = dbDrink ? dbNote(dbDrink, amount) : drinkInfo(drink).note;

  return (
    <div className="flex min-h-[calc(100dvh-120px)] flex-col">
      <AppHeader title="Log a drink" />
      {error && <div className="mb-3"><Notice>{error}</Notice></div>}

      <section data-tour="log-drink" aria-label="Drink" className="mt-2 grid grid-cols-5 gap-2">
        {["water", ...slots.filter((k) => isDrink(k, saved))].map((key) => {
          const db = saved.find((d) => d.code === key);
          const info = drinkInfo(db ? db.type : (key as DrinkType));
          const on = db ? dbDrink?.code === key : !dbDrink && drink === key;
          return (
            <DrinkTile key={key} on={on} label={db ? drinkTitle(db) : info.label} short={db ? db.brand || db.name.split(" ")[0] : SHORT[key]} onClick={() => (db ? pickDb(db) : pickType(key as DrinkType))}>
              <Moji name={info.moji} size={28} />
            </DrinkTile>
          );
        })}
        <DrinkTile label="More" onClick={() => setFindOpen(true)}><span className="grid h-7 place-items-center"><Icon name="search" size={20} /></span></DrinkTile>
      </section>

      <section data-tour="log-amount" aria-label="Amount" className="mt-3 rounded-[24px] border border-line bg-surface p-4">
        <div className="flex items-center justify-between pt-2">
          <StepButton icon="minus" label="Decrease" onStep={() => step(-1)} />
          <label className="min-w-0 text-center">
            <input inputMode="decimal" enterKeyHint="done" autoComplete="off" aria-label="Amount in ounces" value={typed ?? fmtOz(amount, 1)}
              onFocus={(e) => { before.current = { oz: amount, name }; setTyped(fmtOz(amount, 1)); const el = e.currentTarget; requestAnimationFrame(() => el.select()); }}
              onChange={(e) => typeOz(e.target.value)} onBlur={endTyping} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              style={{ width: `calc(${Math.max(2, (typed ?? fmtOz(amount, 1)).length)}ch + 0.25em)` }}
              className="num mx-auto block h-[76px] max-w-full rounded-[14px] bg-transparent text-center text-[88px] font-bold leading-none text-ink outline-none focus:bg-hydro/10 max-[359px]:text-[68px]" />
            <Label className="mt-1.5 truncate">{dbDrink ? `oz · ${drinkTitle(dbDrink)}` : name ? `oz · ${name}` : "oz"}</Label>
          </label>
          <StepButton icon="plus" label="Increase" onStep={() => step(1)} />
        </div>

        <div className="mt-3 flex items-center justify-between">
          <p className="text-[0.8125rem] font-medium text-ink-2">Your sizes</p>
          <button type="button" aria-label="Edit sizes" onClick={() => { setNewOz(""); setAddErr(""); setSizesOpen(true); }} className="-mr-2 flex h-11 items-center px-2 text-[0.8125rem] font-semibold text-hydro">Edit</button>
        </div>
        <ScrollRow sel={`${amount}|${name}`}>
          {bottleList.map((b) => (
            <SizeTile key={b.id} oz={b.size_oz} label={`${b.name}, ${fmtOz(b.size_oz, 1)} oz`} on={amount === b.size_oz && name === b.name} onClick={() => set(b.size_oz, b.name)}>
              <Moji name="bottle" size={16} />
            </SizeTile>
          ))}
          {amounts.map((v) => <SizeTile key={v} oz={v} label={`${fmtOz(v, 1)} oz`} on={amount === v && !name} onClick={() => set(v)}>oz</SizeTile>)}
        </ScrollRow>
      </section>

      <section aria-label="Details" className="mt-3 divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
        <div data-tour="log-when">
          <ListRow icon="clock" title="When" onClick={openPicker} value={<span className={atLabel ? "font-semibold text-hydro" : ""}>{atLabel || "Now"}</span>} />
        </div>
        {!!settings?.supplements.length && (
          <div className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center text-ink-2"><Icon name="pill" size={20} /></span>
            <SupplementChips className="flex-1" keys={settings.supplements} on={supps} onToggle={(k, next) => { setSupps((s) => (next ? [...s, k] : s.filter((x) => x !== k))); haptic(6); }} />
          </div>
        )}
        {note && <p className="px-4 py-3 text-[0.8125rem] text-ink-2">{note}</p>}
      </section>

      <div className="sticky bottom-[calc(92px+env(safe-area-inset-bottom))] mt-auto pt-5">
        <Button variant="primary" size="lg" className="w-full" disabled={!amount || !settings} loading={saving} onClick={submit}>
          Log {fmtOz(amount, 1)} oz{dbDrink ? ` ${drinkTitle(dbDrink)}` : drink !== "water" ? ` ${DRINKS.find((d) => d.type === drink)!.label.toLowerCase()}` : ""}{atLabel ? ` · ${atLabel}` : ""}
        </Button>
      </div>

      <Sheet open={whenOpen} onClose={() => setWhenOpen(false)} title="When did you drink it?">
        <div className="grid grid-cols-3 gap-2">
          {([0, 30, 60] as const).map((min) => {
            const on = min === 0 ? when.kind === "now" : when.kind === "ago" && when.min === min;
            return (
              <button key={min} type="button" aria-pressed={on} onClick={() => { setWhen(min === 0 ? { kind: "now" } : { kind: "ago", min }); setWhenOpen(false); haptic(6); }}
                className={`h-12 rounded-[14px] border text-[0.9375rem] font-semibold transition active:scale-[0.97] ${on ? "border-hydro bg-hydro/10 text-ink" : "border-line bg-surface-2 text-ink-2"}`}>
                {min === 0 ? "Now" : agoLabel(min)}
              </button>
            );
          })}
        </div>
        <p className="caps mb-3 mt-6 text-[0.6875rem] text-ink-2">Or pick a time</p>
        <form noValidate onSubmit={(e) => { e.preventDefault(); applyPicker(); }} className="space-y-4">
          <Segmented label="Day" value={pickDay} onChange={(v) => { setPickDay(v); setWhenErr(""); }} options={[{ value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }]} />
          <Field label="Time" type="time" value={pickTime} onChange={(e) => { setPickTime(e.target.value); setWhenErr(""); }} />
          {whenErr && <Notice>{whenErr}</Notice>}
          <Button type="submit" size="lg" className="w-full" disabled={!pickTime}>Use this time</Button>
        </form>
      </Sheet>

      <DrinkFinder open={findOpen} onClose={() => setFindOpen(false)} saved={saved} current={dbDrink ? null : drink}
        onType={(t) => { setFindOpen(false); pickType(t); showInRow(t); }}
        onPick={(d) => { setFindOpen(false); pickDb(d); showInRow(d.code); }}
        onForget={(code) => { const left = forgetDrink(code); setSaved(left); setSlots((l) => (l.includes(code) ? fillSlots(l.filter((k) => k !== code), left) : l)); if (dbDrink?.code === code) pickType("water"); }} />

      <Sheet open={sizesOpen} onClose={() => setSizesOpen(false)} title="Your sizes">
        {amounts.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {amounts.map((v) => (
              <button key={v} type="button" aria-label={`Remove ${fmtOz(v, 1)} oz`} onClick={() => { updateAmounts(amounts.filter((x) => x !== v)); haptic(6); }}
                className="num flex h-12 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-surface-2 text-[1.0625rem] font-bold active:scale-95">
                {fmtOz(v, 1)} <Icon name="close" size={13} className="text-ink-3" />
              </button>
            ))}
          </div>
        )}
        <form noValidate onSubmit={(e) => { e.preventDefault(); addAmount(); }} className="mt-5 space-y-4">
          <Field label="Add a size" type="number" inputMode="decimal" step="0.1" min={1} max={128} placeholder="Ounces, e.g. 14" value={newOz} onChange={(e) => { setNewOz(e.target.value); setAddErr(""); }} />
          {addErr && <Notice>{addErr}</Notice>}
          <Button type="submit" size="lg" className="w-full" disabled={!newOz}>Add {newOz ? `${newOz} oz` : ""}</Button>
          {missingDefaults.length > 0 && (
            <button type="button" onClick={() => { updateAmounts([...amounts, ...missingDefaults]); toast("Default sizes restored"); }}
              className="min-h-11 w-full text-center text-[0.875rem] font-semibold text-hydro">Restore default sizes ({missingDefaults.map((v) => fmtOz(v, 1)).join(", ")} oz)</button>
          )}
        </form>
      </Sheet>
    </div>
  );
}

const clampOz = (v: number) => Math.max(0, Math.min(128, Math.round(v * 10) / 10));
const agoLabel = (min: number) => `${min < 60 ? `${min} min` : `${min / 60} hr`} ago`;
/** Labels that fit a small tile. */
const SHORT: Record<string, string> = { sports: "Sports", energy: "Energy" };

/** A drink we can show: a type from the picker, or a saved drink that is still on this phone. */
const isDrink = (k: string, saved: DbDrink[]) => PICKABLE_DRINKS.some((d) => d.type === k) || saved.some((d) => d.code === k);
/** Fills the row up to three: what's given, then your newest saved drink, then the common ones. */
function fillSlots(keys: string[], saved: DbDrink[]) {
  return [...new Set([...keys, ...saved.slice(0, 1).map((d) => d.code), "coffee", "tea", "sparkling"])].filter((k) => k !== "water" && isDrink(k, saved)).slice(0, 3);
}
const firstSlots = (saved: DbDrink[]) => fillSlots(readRecentDrinks(), saved);

function dbNote(d: DbDrink, oz: number) {
  const n = nutritionFor(d, oz);
  const bits = [n.sugar_g != null && `${fmtOz(n.sugar_g)} g sugar`, n.caffeine_mg != null && `${Math.round(n.caffeine_mg)} mg caffeine`, n.sodium_mg != null && `${Math.round(n.sodium_mg)} mg sodium`].filter(Boolean);
  return `${bits.length ? `${bits.join(" · ")} in ${fmtOz(oz, 1)} oz.` : "No nutrition listed for this drink."}${(n.sugar_g ?? 0) >= 10 ? " Lots of sugar in a day nudges your goal up a little." : ""}`;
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
function ScrollRow({ sel, children }: { sel: unknown; children: React.ReactNode }) {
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
      className={`no-scrollbar -mx-4 flex scroll-px-4 gap-1.5 overflow-x-auto px-4`}>
      {children}
    </div>
  );
}

const tile = (on: boolean) => `rounded-[16px] border transition active:scale-95 ${on ? "border-hydro bg-hydro/15 text-ink" : "border-line bg-surface-2 text-ink-2"}`;

function DrinkTile({ on, label, short, onClick, children }: { on?: boolean; label: string; short?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={`flex h-[76px] min-w-0 flex-col items-center justify-center gap-1.5 px-0.5 ${tile(!!on)}`}>
      {children}
      <span className="w-full truncate text-center text-[0.6875rem] font-semibold leading-tight">{short ?? label}</span>
    </button>
  );
}

function SizeTile({ oz, on, label, onClick, children }: { oz: number; on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" data-on={on} aria-pressed={on} aria-label={label} onClick={onClick} className={`flex h-[52px] min-w-12 flex-1 shrink-0 flex-col items-center justify-center gap-0.5 ${tile(on)}`}>
      <span className="num text-[1.0625rem] font-bold leading-none text-ink">{fmtOz(oz, 1)}</span>
      <span className="grid h-4 place-items-center text-[0.6875rem] font-semibold leading-none">{children}</span>
    </button>
  );
}

/** Plus or minus one ounce. Hold it down to keep going. */
function StepButton({ icon, label, onStep }: { icon: IconName; label: string; onStep: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  function start() {
    stop();
    held.current = false;
    const run = (n: number) => { held.current = true; onStep(); timer.current = setTimeout(() => run(n + 1), n > 8 ? 60 : 120); };
    timer.current = setTimeout(() => run(0), 420);
  }
  return (
    <button type="button" aria-label={label} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (held.current) { held.current = false; return; } onStep(); }}
      className="grid h-14 w-14 shrink-0 touch-manipulation select-none place-items-center rounded-full border border-line bg-surface-2 active:scale-95"><Icon name={icon} size={24} /></button>
  );
}
