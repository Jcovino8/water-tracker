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
  [/water|poland spring|dasani|aquafina|fiji|evian|essentia|smartwater|core hydration|deer park|crystal geyser|ice mountain|zephyrhills|arrowhead|ozarka|voss|liquid death/i, "water"],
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
  // Over ~16 g per 100 ml is a powder or concentrate listed per 100 g (drink mixes), not the drink as poured.
  const sugarPerOz = sugar != null && sugar <= 16 ? sugar * f : null;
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
  const get = async () => {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error("The drink database isn't answering. Try again in a moment.");
    return ((await r.json()) as { hits?: Hit[] }).hits ?? [];
  };
  let hits = await get();
  // Some drinks (drink mixes like Liquid I.V.) aren't filed under beverages; look again without that filter.
  if (!hits.length) { url.searchParams.set("q", term); hits = await get(); }
  const j = { hits };
  return groupDrinks((j.hits ?? []).map(toDrink).filter((d): d is DbDrink => !!d && /[a-z]/i.test(d.name)), words);
}

const SIZES = [8, 8.4, 10, 12, 15.2, 16, 16.9, 20, 24, 28, 32];
const snap = (oz: number) => SIZES.reduce((b, s) => (Math.abs(s - oz) < Math.abs(b - oz) ? s : b), SIZES[0]);
const median = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const isZero = (d: DbDrink) => /\b(zero|diet|sugar[- ]?free|no sugar|sans sucre|light|ultra)\b/i.test(d.name) || (d.sugarPerOz != null && d.sugarPerOz < 0.15);
/** Popular brands under one name, however the database spells them. */
const BRANDS: [RegExp, string][] = [
  [/coca|\bcoke\b/i, "Coca-Cola"], [/pepsi/i, "Pepsi"], [/dr\.?[ -]?pepper/i, "Dr Pepper"], [/sprite/i, "Sprite"], [/fanta/i, "Fanta"],
  [/mountain dew|mtn dew/i, "Mountain Dew"], [/7 ?up/i, "7UP"], [/canada dry/i, "Canada Dry"], [/a ?& ?w\b/i, "A&W"],
  [/monster/i, "Monster"], [/red ?bull/i, "Red Bull"], [/cel[cs]ius/i, "Celsius"], [/\bbang\b/i, "Bang"], [/rockstar/i, "Rockstar"], [/\bghost\b/i, "Ghost"], [/alani/i, "Alani Nu"],
  [/gatorade/i, "Gatorade"], [/powerade/i, "Powerade"], [/body ?armor/i, "BodyArmor"], [/\bprime\b/i, "Prime"], [/liquid ?i\.?v/i, "Liquid I.V."], [/pedialyte/i, "Pedialyte"],
  [/smart ?water|glaceau/i, "smartwater"], [/la ?croix/i, "LaCroix"], [/bubly/i, "bubly"], [/perrier/i, "Perrier"], [/pellegrino/i, "San Pellegrino"], [/topo chico/i, "Topo Chico"], [/polar/i, "Polar"],
  [/starbucks/i, "Starbucks"], [/dunkin/i, "Dunkin'"], [/arizona/i, "AriZona"], [/snapple/i, "Snapple"], [/lipton/i, "Lipton"], [/fairlife/i, "fairlife"],
  [/tropicana/i, "Tropicana"], [/simply/i, "Simply"], [/minute maid/i, "Minute Maid"], [/ocean spray/i, "Ocean Spray"], [/olipop/i, "Olipop"], [/poppi/i, "Poppi"],
];
const titleCase = (b: string) => b.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
function brandOf(d: DbDrink): string {
  const text = `${d.brand ?? ""} ${d.name}`;
  for (const [re, b] of BRANDS) if (re.test(text)) return b;
  return titleCase((d.brand || d.name.split(/\s+/).slice(0, 2).join(" ")).replace(/-/g, " ").replace(/[,;:/]+/g, " ").replace(/\s+/g, " ").trim());
}
const brandKey = (b: string) => b.toLowerCase().replace(/[^a-z0-9]/g, "");
function lev(a: string, b: string) {
  const m = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = Math.min(m[j] + 1, m[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return m[b.length];
}
/** Does the brand match what was typed (prefix, or a typo or two)? */
function matches(brand: string, words: string[]) {
  const toks = brand.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (toks.some((t) => words.some((w) => t.startsWith(w) || (w.startsWith(t) && t.length >= 3)))) return true;
  // Typos: compare what was typed with the start of the whole brand name ("celcius" ~ "celsius", "dr peper" ~ "drpepper").
  const q = words.join(""), b = brandKey(brand);
  if (q.length < 4) return false;
  const max = q.length >= 8 ? 2 : 1;
  return Math.min(lev(q, b.slice(0, q.length)), lev(q, b.slice(0, q.length + 1)), lev(q, b)) <= max;
}

/**
 * Flavors and sizes don't change what matters per ounce, so collapse results to brand × regular/zero sugar,
 * at the most common size with typical nutrition. "Gatorade" -> Gatorade (20 oz), Gatorade Zero Sugar (20 oz).
 */
export function groupDrinks(list: DbDrink[], words: string[] = []): DbDrink[] {
  const groups = new Map<string, DbDrink[]>();
  const brands = new Map<string, string>();
  for (const d of list) {
    const b = brandOf(d);
    const plain = d.type === "water" || d.type === "sparkling"; // water has no "zero sugar" version
    const k = `${brandKey(b)}|${!plain && isZero(d) ? "z" : "r"}`;
    brands.set(k, b);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  // Keep the brands you were looking for; fall back to everything if none match (e.g. searching "lemonade").
  const all = [...groups.entries()];
  const hit = all.filter(([k]) => matches(brands.get(k)!, words));
  // A regular group with no sugar listed next to a zero-sugar one is the same drink (e.g. Celsius).
  const known = (ds: DbDrink[]) => ds.some((d) => d.sugarPerOz != null);
  // A "regular" group whose sugar is unknown or near zero, next to a zero-sugar one, is that same drink (e.g. Celsius).
  const lowSugar = (ds: DbDrink[]) => { const m = median(ds.map((d) => d.sugarPerOz)); return m == null || m < 0.15; };
  const pool = (hit.length ? hit : all).filter(([k, ds]) => !(k.endsWith("|r") && (!known(ds) || lowSugar(ds)) && groups.has(k.slice(0, -1) + "z")));
  return pool.sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([k, ds]) => {
    const brand = brands.get(k)!;
    const zero = k.endsWith("|z");
    // The size most people log (a 12 oz can, a 20 oz bottle); it can be changed on the log screen.
    const sizes = ds.map((d) => snap(d.servingOz));
    const oz = sizes.sort((a, b) => sizes.filter((x) => x === b).length - sizes.filter((x) => x === a).length)[0];
    const plain = ds[0].type === "water" || ds[0].type === "sparkling";
    const sugar = zero || (plain && ds.some((d) => d.sugarPerOz === 0)) ? 0 : median(ds.map((d) => d.sugarPerOz));
    return {
      code: `g:${k}`.slice(0, 40), brand: undefined, name: `${brand}${zero ? " Zero Sugar" : ""}`.slice(0, 80),
      type: ds[0].type, servingOz: oz, sugarPerOz: sugar, caffeinePerOz: median(ds.map((d) => d.caffeinePerOz)), sodiumPerOz: median(ds.map((d) => d.sodiumPerOz)),
    };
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

const RECENT_KEY = "fathom.recent_drinks.v1";
/** What you last logged on the Log screen, newest first: a drink type, or a saved drink's code. */
export function readRecentDrinks(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k) => typeof k === "string") : [];
  } catch { return []; }
}
export function noteRecentDrink(key: string) {
  if (key === "water") return; // always first in the row
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...readRecentDrinks().filter((k) => k !== key)].slice(0, 6))); } catch {}
}

/** Nutrition for a logged amount, ready for the water_entries row. */
export function nutritionFor(d: DbDrink, oz: number) {
  const r = (v: number | null) => (v == null ? undefined : Math.round(v * oz * 10) / 10);
  return { sugar_g: r(d.sugarPerOz), caffeine_mg: r(d.caffeinePerOz), sodium_mg: r(d.sodiumPerOz), product_name: drinkTitle(d).slice(0, 120), product_code: d.code };
}
export type Nutrition = ReturnType<typeof nutritionFor>;

/** "Coca-Cola Original", not "Coca-Cola Coca-Cola Original". */
export const drinkTitle = (d: Pick<DbDrink, "name" | "brand">) => (!d.brand || d.name.toLowerCase().includes(d.brand.toLowerCase()) ? d.name : `${d.brand} ${d.name}`);
