"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addAdjustment, Adjustment, errorText, fmtOz, removeAdjustment } from "@/lib/tally";
import { Moji, MojiName } from "@/components/tallymoji";
import { Button, Card, Field, Icon, Label, Notice, SectionHeader, Segmented, Sheet, toast } from "@/components/ui";

const WEATHER_KEY = "tally_weather"; // { lat, lon, day } — coarse location stays on this device

const label = (a: Adjustment): { moji: MojiName; text: string } => {
  const d = a.detail;
  switch (a.kind) {
    case "heat": return { moji: "sunrise", text: `Heat · ${d.high_f}°F high` };
    case "workout": return /sauna|steam/i.test(d.activity ?? "") ? { moji: "flame", text: `${d.activity} · ${d.minutes} min` } : { moji: "bolt", text: `${d.activity ?? "Workout"} · ${d.minutes} min ${d.intensity}` };
    case "alcohol": return { moji: "moon", text: `${d.drinks} alcoholic ${d.drinks === 1 ? "drink" : "drinks"}` };
    case "recovery": return { moji: "shield", text: d.recovery != null && d.recovery < 34 ? `Low recovery · ${d.recovery}%` : `Short sleep · ${d.sleep_hours} h` };
    case "catchup": return { moji: "up", text: `Catch-up · ${d.yesterday_oz} of ${d.yesterday_goal} oz yesterday` };
    case "caffeine": return { moji: "bolt", text: `Caffeine · ${d.servings} caffeinated ${d.servings === 1 ? "drink" : "drinks"}` };
  }
};

async function forecastHighF(lat: number, lon: number) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`;
  const r = await fetch(url);
  if (!r.ok) throw new Error("Weather unavailable.");
  const j = await r.json();
  const v = j?.daily?.temperature_2m_max?.[0];
  if (typeof v !== "number") throw new Error("Weather unavailable.");
  return v;
}

export function SmartGoal({ base, adjustments, today, onChange }: { base: number; adjustments: Adjustment[]; today: string; onChange: () => void }) {
  const [sheet, setSheet] = useState<null | "workout" | "alcohol">(null);
  const [error, setError] = useState("");
  const [weatherOn, setWeatherOn] = useState(false);
  const total = base + adjustments.reduce((s, a) => s + Number(a.oz), 0);
  const visible = adjustments.filter((a) => Number(a.oz) > 0);

  // Refresh the heat adjustment once per day if the user opted in.
  useEffect(() => {
    let saved: { lat: number; lon: number; day?: string } | null = null;
    try { saved = JSON.parse(localStorage.getItem(WEATHER_KEY) || "null"); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read device preference on mount
    setWeatherOn(!!saved);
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

  return (
    <>
      <SectionHeader title="Today's goal" action={<span className="num text-[15px] font-bold">{fmtOz(total)} oz</span>} />
      <Card className="p-4">
        <div className="flex items-center justify-between text-[14px]">
          <span className="text-ink-2">Base goal</span><span className="num font-semibold">{fmtOz(base)} oz</span>
        </div>
        {visible.map((a) => {
          const l = label(a);
          return (
            <div key={a.id} className="mt-2.5 flex items-center gap-2.5 text-[14px]">
              <Moji name={l.moji} size={20} />
              <span className="min-w-0 flex-1 truncate text-ink-2">{l.text}</span>
              <span className="num font-semibold text-hydro">+{fmtOz(Number(a.oz))}</span>
              {a.kind !== "heat" && (
                <button type="button" aria-label="Remove" className="text-ink-3" onClick={async () => {
                  try { await removeAdjustment(a.id); onChange(); } catch (e) { setError(errorText(e)); }
                }}><Icon name="close" size={14} /></button>
              )}
            </div>
          );
        })}
        {error && <div className="mt-3"><Notice>{error}</Notice></div>}
        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
          <Chip onClick={() => setSheet("workout")}><Moji name="bolt" size={16} /> Workout</Chip>
          <Chip onClick={() => setSheet("alcohol")}><Moji name="moon" size={16} /> Alcohol</Chip>
          {!weatherOn && <Chip onClick={enableWeather}><Moji name="sunrise" size={16} /> Adjust for heat</Chip>}
          <Link href="/health" className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-line px-3.5 text-[13px] font-medium text-ink-2"><Moji name="wave" size={16} /> Sync wearable</Link>
        </div>
      </Card>

      <WorkoutSheet open={sheet === "workout"} onClose={() => setSheet(null)} onSaved={(oz) => { toast(`+${oz} oz for your workout`); onChange(); }} />
      <AlcoholSheet open={sheet === "alcohol"} onClose={() => setSheet(null)} onSaved={(oz) => { toast(`+${oz} oz to offset`); onChange(); }} />
    </>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface-2 px-3.5 text-[13px] font-medium active:scale-95">
      {children}
    </button>
  );
}

function WorkoutSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (oz: number) => void }) {
  const [activity, setActivity] = useState("Run");
  const [minutes, setMinutes] = useState("45");
  const [intensity, setIntensity] = useState<"light" | "moderate" | "hard">("moderate");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const heat = activity === "Sauna" ? 10 : activity === "Steam room" ? 5 : 0; // oz per 15 min (matches the server's activity_oz)
  const preview = heat ? Math.min(48, Math.round((Number(minutes) || 0) / 15 * heat))
    : Math.min(64, Math.round((Number(minutes) || 0) / 30 * { light: 8, moderate: 12, hard: 16 }[intensity]));
  return (
    <Sheet open={open} onClose={onClose} title="Log a workout">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {["Run", "Ride", "Gym", "Sports", "Sauna", "Steam room", "Other"].map((a) => (
            <button key={a} type="button" onClick={() => setActivity(a)}
              className={`h-9 rounded-full border px-3.5 text-[13px] font-medium ${activity === a ? "border-white bg-white text-black" : "border-line text-ink-2"}`}>{a}</button>
          ))}
        </div>
        <Field label="Minutes" type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        {heat ? (
          <p className="text-[13px] text-ink-3">{activity === "Sauna" ? "Dry sauna: about 10 oz per 15 minutes." : "Steam room: about 5 oz per 15 minutes (less sweat evaporates)."}</p>
        ) : (
          <div><Label className="mb-2">Intensity</Label>
            <Segmented value={intensity} onChange={setIntensity} options={[{ value: "light", label: "Light" }, { value: "moderate", label: "Moderate" }, { value: "hard", label: "Hard" }]} /></div>
        )}
        <p className="text-[14px] text-ink-2">Adds <span className="num text-[17px] font-bold text-hydro">{preview} oz</span> to today&apos;s goal to replace sweat loss.</p>
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { const oz = await addAdjustment("workout", Number(minutes), { intensity, activity }); onSaved(oz); onClose(); }
          catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
        }}>Add workout</Button>
      </div>
    </Sheet>
  );
}

function AlcoholSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (oz: number) => void }) {
  const [n, setN] = useState(1);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="Alcoholic drinks">
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))} className="grid h-14 w-14 place-items-center rounded-full bg-surface-2"><Icon name="minus" size={22} /></button>
          <div className="text-center"><p className="num text-[64px] font-bold leading-none">{n}</p><Label className="mt-1">{n === 1 ? "Drink" : "Drinks"}</Label></div>
          <button type="button" aria-label="More" onClick={() => setN(Math.min(6, n + 1))} className="grid h-14 w-14 place-items-center rounded-full bg-surface-2"><Icon name="plus" size={22} /></button>
        </div>
        <p className="text-[14px] text-ink-2">Alcohol increases fluid loss. Adds <span className="num text-[17px] font-bold text-hydro">{n * 8} oz</span> of water to today&apos;s goal. These don&apos;t count as hydration.</p>
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { const oz = await addAdjustment("alcohol", n); onSaved(oz); onClose(); setN(1); }
          catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
        }}>Add {n} {n === 1 ? "drink" : "drinks"}</Button>
      </div>
    </Sheet>
  );
}
