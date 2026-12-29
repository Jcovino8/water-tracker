// Metric entry for body measures and bottle size (0161). Storage stays in inches, lb and whole oz (bottle sizes are rounded server-side); this only converts input.
export type BodyUnits = "imperial" | "metric";
const KEY = "fathom:bodyUnits";
const IMPERIAL_REGIONS = new Set(["US", "LR", "MM"]);

/** Saved choice, else from the locale's region (US, Liberia and Myanmar use feet and pounds). Client only. */
export function defaultBodyUnits(): BodyUnits {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "imperial" || saved === "metric") return saved;
  } catch { /* storage disabled */ }
  try {
    const loc = new Intl.Locale(Intl.NumberFormat().resolvedOptions().locale);
    const region = loc.region ?? (loc.maximize().region || "");
    return region && !IMPERIAL_REGIONS.has(region) ? "metric" : "imperial";
  } catch { return "imperial"; }
}
export function saveBodyUnits(u: BodyUnits) {
  try { window.localStorage.setItem(KEY, u); } catch { /* storage disabled */ }
}

export const cmToInches = (cm: number) => Math.round(cm / 2.54);
export const kgToLbs = (kg: number) => Math.round(kg * 2.20462);
export const inchesToCm = (inches: number) => Math.round(inches * 2.54);
export const lbsToKg = (lb: number) => Math.round(lb / 2.20462);
export const mlToOz = (ml: number) => Math.round((ml / 29.5735) * 10) / 10;
export const ozToMl = (oz: number) => Math.round(oz * 29.5735);

// Bounds sit inside the imperial ones after rounding (0165): 91-250 cm -> 36-98 in, 27-317 kg -> 60-699 lb,
// 110-2000 ml -> 4-68 oz (validBottle and the DB need 4-128 oz).
export const validCm = (v: string) => { const n = Number(v); return v.trim() !== "" && n >= 91 && n <= 250; };
export const validKg = (v: string) => { const n = Number(v); return v.trim() !== "" && n >= 27 && n <= 317; };
export const validMl = (v: string) => { const n = Number(v); return v.trim() !== "" && n >= 110 && n <= 2000; };
export const ML_RANGE_COPY = "Enter 110 to 2000 ml.";
