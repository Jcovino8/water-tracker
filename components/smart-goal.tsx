"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { addAdjustment, Adjustment, MAX_ADJUST_OZ, MAX_ALCOHOL_DRINKS, MAX_DAILY_GOAL_OZ, errorText, fetchHealthConnections, fmtOz, removeAdjustment } from "@/lib/tally";
import { useCachedState } from "@/lib/view-cache";
import { Moji, MojiName } from "@/components/tallymoji";
import { Button, Icon, Label, Notice, Sheet, toast } from "@/components/ui";

const WEATHER_KEY = "tally_weather"; // { lat, lon, day } — coarse location stays on this device

/** Running-style activities get the shoe; lifting and everything else gets the dumbbell. */
const CARDIO = /run|jog|walk|hik|treadmill|sprint|track|cross ?country|marathon|cardio|elliptical|stair/i;

const label = (a: Adjustment): { moji: MojiName; text: string } => {
  const d = a.detail;
  switch (a.kind) {
    case "heat": return { moji: "sun", text: `Heat · ${d.high_f}°F high` };
    case "workout": return /sauna|steam/i.test(d.activity ?? "") ? { moji: "steam", text: `${d.activity} · ${d.minutes} min` }
      : { moji: CARDIO.test(d.activity ?? "") ? "shoe" : "dumbbell", text: `${d.activity ?? "Workout"} · ${d.minutes} min ${d.intensity}` };
    case "alcohol": return { moji: "wine", text: `${d.drinks} alcoholic ${d.drinks === 1 ? "drink" : "drinks"}` };
    case "recovery": return { moji: "bed", text: d.recovery != null && d.recovery < 34 ? `Low recovery · ${d.recovery}%` : `Short sleep · ${d.sleep_hours} h` };
    case "catchup": return { moji: "bottle", text: `Catch-up · ${d.yesterday_oz} of ${d.yesterday_goal} oz yesterday` };
    case "sugar": return { moji: "soda", text: `Sugary drinks · ${d.sugar_g} g sugar today` };
    case "caffeine": return { moji: "coffee", text: `Caffeine · ${d.servings} caffeinated ${d.servings === 1 ? "drink" : "drinks"}` };
  }
};

/** For the one-line summary. */
const SHORT: Record<Adjustment["kind"], string> = { heat: "Heat", workout: "Workout", alcohol: "Alcohol", recovery: "Recovery", catchup: "Catch-up", sugar: "Sugar", caffeine: "Caffeine" };

async function forecastHighF(lat: number, lon: number) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`;
  const r = await fetch(url);
  if (!r.ok) throw new Error("Weather unavailable.");
  const j = await r.json();
  const v = j?.daily?.temperature_2m_max?.[0];
  if (typeof v !== "number") throw new Error("Weather unavailable.");
  return v;
}

/** Today's goal, as the last row of the Today's plan card. Tapping it opens what it's made of and what can change it. */
export function SmartGoal({ base, adjustments, today, onChange }: { base: number; adjustments: Adjustment[]; today: string; onChange: () => void }) {
  const [sheet, setSheet] = useState<null | "alcohol">(null);
  // Workouts only come from a connected wearable.
  const [wearable, setWearable] = useCachedState<string | null | undefined>("home.wearable", undefined);
  useEffect(() => {
    fetchHealthConnections()
      .then((c) => { const w = c.find((x) => x.has_token || x.provider === "apple"); setWearable(w ? (w.provider === "whoop" ? "WHOOP" : w.provider === "apple" ? "Apple Health" : w.provider) : null); })
      .catch(() => setWearable((w) => w ?? null));
  }, [setWearable]);
  const [error, setError] = useState("");
  const [weatherOn, setWeatherOn] = useState(() => { try { return !!JSON.parse(localStorage.getItem(WEATHER_KEY) || "null"); } catch { return false; } });
  const total = base + adjustments.reduce((s, a) => s + Number(a.oz), 0);
  const visible = adjustments.filter((a) => Number(a.oz) > 0);
  const atMax = total - base >= Math.min(MAX_ADJUST_OZ, MAX_DAILY_GOAL_OZ - base) - 0.5;
  const drinksToday = adjustments.filter((a) => a.kind === "alcohol" && Number(a.oz) > 0).reduce((s, a) => s + Number(a.detail?.drinks ?? 0), 0);

  // Refresh the heat adjustment once per day if the user opted in.
  useEffect(() => {
    let saved: { lat: number; lon: number; day?: string } | null = null;
    try { saved = JSON.parse(localStorage.getItem(WEATHER_KEY) || "null"); } catch { /* ignore */ }
    if (!saved || saved.day === today) return;
    forecastHighF(saved.lat, saved.lon)
      .then((high) => addAdjustment("heat", high))
      .then(() => { localStorage.setItem(WEATHER_KEY, JSON.stringify({ ...saved, day: today })); onChange(); })
      .catch(() => {});
  }, [today, onChange]);

  async function enableWeather() {
    setError("");
    if (!navigator.geolocation) return setError("Location isn't available on this device.");
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const lat = Math.round(pos.coords.latitude * 10) / 10, lon = Math.round(pos.coords.longitude * 10) / 10; // ~10 km precision
        const high = await forecastHighF(lat, lon);
        const oz = await addAdjustment("heat", high);
        localStorage.setItem(WEATHER_KEY, JSON.stringify({ lat, lon, day: today }));
        setWeatherOn(true);
        toast(oz ? `+${oz} oz for a ${Math.round(high)}°F day` : `${Math.round(high)}°F today, no change needed`);
        onChange();
      } catch (e) { setError(errorText(e)); }
    }, () => setError("Location permission was denied."), { maximumAge: 6 * 3600_000, timeout: 15000 });
  }

  const [open, setOpen] = useState(false);
  const panel = useId();
  const short = [`Base ${fmtOz(base)}`, ...visible.map((a) => `${SHORT[a.kind]} +${fmtOz(Number(a.oz))}`)].join(" · ");

  return (
    <>
      <div data-tour="goal">
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 py-1 text-left">
          <Moji name="target" size={24} />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] font-medium">Today&apos;s goal <span className="num ml-0.5 text-[17px] font-bold">{fmtOz(total)} oz</span></span>
            <span className="mt-0.5 block text-[0.8125rem] leading-snug text-ink-3">{short}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[0.8125rem] font-semibold text-hydro">{open ? "Close" : "Adjust"}
            <Icon name="chevron" size={13} className={`transition-transform ${open ? "-rotate-90" : "rotate-90"}`} /></span>
        </button>
        {/* A safety note, so it shows whether or not the breakdown is open. */}
        {atMax && <p className="mt-2 text-[0.75rem] leading-snug text-ink-3">Today&apos;s goal is at the safe maximum. Your kidneys can only clear about 1 L of water an hour, so Fathom won&apos;t push it higher.</p>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={panel} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }} className="-mx-4 overflow-hidden px-4">
            <div className="mt-3 flex items-center justify-between text-[0.875rem]">
              <span className="text-ink-2">Base goal</span><span className="num font-semibold">{fmtOz(base)} oz</span>
            </div>
            {visible.map((a) => {
              const l = label(a);
              return (
                <div key={a.id} className="mt-2.5 flex items-center gap-2.5 text-[0.875rem]">
                  <Moji name={l.moji} size={20} />
                  <span className="min-w-0 flex-1 truncate text-ink-2">{l.text}</span>
                  <span className="num font-semibold text-hydro">+{fmtOz(Number(a.oz))}</span>
                  {a.kind !== "heat" && (
                    <button type="button" aria-label={`Remove ${l.text}`} className="-my-1.5 -mr-2 grid h-8 w-8 place-items-center text-ink-3" onClick={async () => {
                      try { await removeAdjustment(a.id); onChange(); } catch (e) { setError(errorText(e)); }
                    }}><Icon name="close" size={14} /></button>
                  )}
                </div>
              );
            })}
            {error && <div className="mt-3"><Notice>{error}</Notice></div>}
            <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
              <Chip onClick={() => setSheet("alcohol")}><Moji name="wine" size={16} /> Alcohol</Chip>
              {!weatherOn && <Chip onClick={enableWeather}><Moji name="sun" size={16} /> Adjust for heat</Chip>}
              {wearable === null && <Link href="/health" className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-line px-3.5 text-[0.8125rem] font-medium text-ink-2"><Moji name="dumbbell" size={16} /> Connect a wearable for workouts</Link>}
            </div>
            {wearable && <p className="mt-3 flex items-center gap-1.5 text-[0.75rem] text-ink-3"><Moji name="dumbbell" size={14} /> Workouts sync automatically from {wearable}.</p>}
          </motion.div>
        )}
      </AnimatePresence>

      <AlcoholSheet left={Math.max(0, MAX_ALCOHOL_DRINKS - drinksToday)} open={sheet === "alcohol"} onClose={() => setSheet(null)} onSaved={(oz) => { toast(oz ? `+${oz} oz to offset` : "Goal is already at the safe maximum"); onChange(); }} />
    </>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface-2 px-3.5 text-[0.8125rem] font-medium active:scale-95">
      {children}
    </button>
  );
}

function AlcoholSheet({ open, onClose, onSaved, left }: { open: boolean; onClose: () => void; onSaved: (oz: number) => void; left: number }) {
  const [n, setN] = useState(1);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const count = Math.min(n, Math.max(1, left)); // never show more than today's remaining allowance
  return (
    <Sheet open={open} onClose={onClose} title="Alcoholic drinks">
      <div className="space-y-5">
        {left > 0 && <div className="flex items-center justify-between">
          <button type="button" aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))} className="grid h-14 w-14 place-items-center rounded-full bg-surface-2"><Icon name="minus" size={22} /></button>
          <div className="text-center"><p className="num text-[64px] font-bold leading-none">{count}</p><Label className="mt-1">{count === 1 ? "Drink" : "Drinks"}</Label></div>
          <button type="button" aria-label="More" onClick={() => setN(Math.min(Math.max(1, left), n + 1))} className="grid h-14 w-14 place-items-center rounded-full bg-surface-2"><Icon name="plus" size={22} /></button>
        </div>}
        {left > 0 && <p className="text-[0.875rem] text-ink-2">Alcohol increases fluid loss. Adds <span className="num text-[17px] font-bold text-hydro">{count * 8} oz</span> of water to today&apos;s goal. These don&apos;t count as hydration.</p>}
        <p className="text-[0.75rem] leading-snug text-ink-3">{left > 0 ? `Fathom offsets up to ${MAX_ALCOHOL_DRINKS} drinks a day (${left} left today). Past that, extra water won't cancel out more alcohol and too much water can be harmful.` : `You've hit today's limit of ${MAX_ALCOHOL_DRINKS} drinks. Extra water won't cancel out more alcohol, so pace yourself and add electrolytes.`}</p>
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { const oz = await addAdjustment("alcohol", count); onSaved(oz); onClose(); setN(1); }
          catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
        }} disabled={left === 0}>{left === 0 ? "Daily limit reached" : `Add ${count} ${count === 1 ? "drink" : "drinks"}`}</Button>
      </div>
    </Sheet>
  );
}
