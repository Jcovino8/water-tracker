import type { DrinkType } from "@/lib/tally";

/**
 * Drink lookup backed by Open Food Facts (open database, nutrition per 100 ml).
 * Picked drinks are saved on this device so they show up as boxes on the log screen.
 */
export type DbDrink = {
  code: string;
  name: string;
  brand?: string;
  type: DrinkType;
  servingOz: number;
  /** Per fl oz. null = not listed in the database. */
  sugarPerOz: number | null;
  caffeinePerOz: number | null;
  sodiumPerOz: number | null;
};

const ML_PER_OZ = 29.5735;
const SAVED_KEY = "fathom.saved_drinks.v1";
const MAX_SAVED = 24;

/** Typical serving for each generic drink, in fl oz (US can/cup/bottle sizes). */
export const DEFAULT_SERVING_OZ: Record<DrinkType, number | null> = {
  water: null, // keeps your bottle
  sparkling: 12, // can
  electrolyte: 16,
  sports: 20, // Gatorade/Powerade bottle
  tea: 8, // cup
  coffee: 12, // tall / standard mug
  milk: 8, // cup
  juice: 8, // cup
  soda: 12, // can
  energy: 16, // Monster/Celsius-size can is 12-16; 16 is the most common
};

const RULES: [RegExp, DrinkType][] = [
  [/monster|red ?bull|celsius|bang|reign|rockstar|energy|ghost|prime energy|c4/i, "energy"],
  [/gatorade|powerade|bodyarmor|body armor|sports? drink|electrolyte|liquid ?iv|lmnt|nuun|pedialyte|prime hydration/i, "sports"],
  [/coffee|espresso|latte|cold brew|cappuccino|frappuccino|mocha|starbucks|dunkin/i, "coffee"],
  [/\btea\b|matcha|chai|arizona|snapple|kombucha/i, "tea"],
  [/milk|fairlife|kefir|lait/i, "milk"],
  [/juice|lemonade|smoothie|tropicana|simply|naked|ocean spray|minute maid/i, "juice"],
  [/sparkling|seltzer|la ?croix|bubly|perrier|san pellegrino|topo chico|polar|spindrift|mineral water/i, "sparkling"],
  [/cola|coke|pepsi|sprite|fanta|dr\.? ?pepper|mountain dew|mtn dew|ginger ale|root beer|soda|7 ?up|olipop|poppi|schweppes/i, "soda"],
  [/water/i, "water"],
];
export function guessType(text: string): DrinkType {
  for (const [re, t] of RULES) if (re.test(text)) return t;
  return "soda";
}

type Hit = { code?: string; product_name?: string; brands?: string[] | string; serving_quantity?: number; serving_quantity_unit?: string; nutriments?: Record<string, number> };
const per100 = (n: Record<string, number> | undefined, k: string) => (n && typeof n[`${k}_100g`] === "number" ? n[`${k}_100g`] : null);
const cleanBrand = (b: Hit["brands"]) => (Array.isArray(b) ? b[0] : b)?.replace(/^xx:/, "").split(",")[0].trim() || undefined;

function toDrink(h: Hit): DbDrink | null {
  const name = h.product_name?.trim();
  if (!h.code || !name) return null;
  const brand = cleanBrand(h.brands);
  const n = h.nutriments;
  const sugar = per100(n, "sugars"), caf = per100(n, "caffeine"), na = per100(n, "sodium");
  // Values are per 100 g/ml; sodium and caffeine are stored in grams.
  const f = ML_PER_OZ / 100;
  const sugarPerOz = sugar != null && sugar <= 60 ? sugar * f : null;
  const caffeinePerOz = caf != null && caf < 1 ? caf * 1000 * f : null;
  const sodiumPerOz = na != null && na < 2 ? na * 1000 * f : null;
  const type = guessType(`${name} ${brand ?? ""}`);
  const ml = h.serving_quantity && (!h.serving_quantity_unit || /ml|g/i.test(h.serving_quantity_unit)) ? h.serving_quantity : 0;
  const servingOz = ml >= 60 && ml <= 1500 ? Math.round((ml / ML_PER_OZ) * 2) / 2 : DEFAULT_SERVING_OZ[type] ?? 12;
  return { code: h.code.slice(0, 40), name: name.slice(0, 80), brand, type, servingOz, sugarPerOz, caffeinePerOz, sodiumPerOz };
}

export async function searchDrinks(q: string, signal?: AbortSignal): Promise<DbDrink[]> {
  const words = q.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/).filter(Boolean).slice(0, 5);
  if (words.join("").length < 2) return [];
  // Each word matches as a prefix (still typing) or with a typo or two (fuzzy).
  const term = words.map((w) => (w.length >= 4 ? `(${w}* OR ${w}~)` : `${w}*`)).join(" ");
  const url = new URL("https://search.openfoodfacts.org/search");
  url.searchParams.set("q", `${term} categories:"en:beverages"`);
  url.searchParams.set("page_size", "30"); // best match first; popularity sorting buries fuzzy hits
  url.searchParams.set("fields", "code,product_name,brands,serving_quantity,serving_quantity_unit,nutriments");
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error("The drink database isn't answering. Try again in a moment.");
  const j = (await r.json()) as { hits?: Hit[] };
  const seen = new Set<string>();
  return (j.hits ?? []).map(toDrink).filter((d): d is DbDrink => {
    if (!d || !/[a-z]/i.test(d.name)) return false;
    const k = `${d.brand ?? ""}|${d.name}`.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function readSavedDrinks(): DbDrink[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((d) => d && typeof d.code === "string" && typeof d.name === "string") : [];
  } catch { return []; }
}
export function saveDrink(d: DbDrink) {
  const next = [d, ...readSavedDrinks().filter((x) => x.code !== d.code)].slice(0, MAX_SAVED);
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch {}
  return next;
}
export function forgetDrink(code: string) {
  const next = readSavedDrinks().filter((x) => x.code !== code);
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch {}
  return next;
}

/** Nutrition for a logged amount, ready for the water_entries row. */
export function nutritionFor(d: DbDrink, oz: number) {
  const r = (v: number | null) => (v == null ? undefined : Math.round(v * oz * 10) / 10);
  return { sugar_g: r(d.sugarPerOz), caffeine_mg: r(d.caffeinePerOz), sodium_mg: r(d.sodiumPerOz), product_name: drinkTitle(d).slice(0, 120), product_code: d.code };
}
export type Nutrition = ReturnType<typeof nutritionFor>;

/** "Coca-Cola Original", not "Coca-Cola Coca-Cola Original". */
export const drinkTitle = (d: Pick<DbDrink, "name" | "brand">) => (!d.brand || d.name.toLowerCase().includes(d.brand.toLowerCase()) ? d.name : `${d.brand} ${d.name}`);
