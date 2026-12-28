// Playful comparisons for how much water a group has logged. Values are rounded, everyday approximations.

export type FunFact = { key: string; emoji: string; text: string; detail?: string; family?: string; nice?: boolean };

type Volume = { key: string; emoji: string; one: string; many: string; oz: number; note?: string };
type Rate = { key: string; emoji: string; label: string; ozPerSec: number };
type Weight = { key: string; emoji: string; label: string; lb: number };
type Height = { key: string; emoji: string; label: string; ft: number };

const GAL = 128;

const VOLUMES: Volume[] = [
  { key: "espresso", emoji: "☕", one: "espresso shot", many: "espresso shots", oz: 1 },
  { key: "shot", emoji: "🥃", one: "shot glass", many: "shot glasses", oz: 1.5 },
  { key: "teacup", emoji: "🫖", one: "teacup", many: "teacups", oz: 6 },
  { key: "coconut", emoji: "🥥", one: "coconut's worth", many: "coconuts' worth", oz: 8, note: "of coconut water" },
  { key: "can", emoji: "🥤", one: "soda can", many: "soda cans", oz: 12 },
  { key: "pint", emoji: "🍺", one: "pint glass", many: "pint glasses", oz: 16 },
  { key: "bottle", emoji: "💧", one: "standard water bottle", many: "standard water bottles", oz: 16.9 },
  { key: "wine", emoji: "🍷", one: "wine bottle", many: "wine bottles", oz: 25.4 },
  { key: "rambler", emoji: "🧊", one: "Yeti tumbler", many: "Yeti tumblers", oz: 30 },
  { key: "nalgene", emoji: "🏕️", one: "Nalgene", many: "Nalgenes", oz: 32 },
  { key: "quencher", emoji: "🥛", one: "Stanley Quencher", many: "Stanley Quenchers", oz: 40 },
  { key: "soaker", emoji: "🔫", one: "full Super Soaker tank", many: "full Super Soaker tanks", oz: 67 },
  { key: "2liter", emoji: "🍾", one: "two-liter soda", many: "two-liter sodas", oz: 67.6 },
  { key: "gallon", emoji: "🥛", one: "gallon jug", many: "gallon jugs", oz: GAL },
  { key: "fishbowl", emoji: "🐠", one: "goldfish bowl", many: "goldfish bowls", oz: GAL },
  { key: "flush", emoji: "🚽", one: "toilet flush", many: "toilet flushes", oz: 1.6 * GAL },
  { key: "wateringcan", emoji: "🪴", one: "watering can", many: "watering cans", oz: 2 * GAL },
  { key: "showermin", emoji: "🚿", one: "minute of showering", many: "minutes of showering", oz: 2.1 * GAL },
  { key: "cooler", emoji: "🏈", one: "Gatorade dunk", many: "Gatorade dunks", oz: 5 * GAL, note: "on a winning coach" },
  { key: "jug", emoji: "🏢", one: "office water-cooler jug", many: "office water-cooler jugs", oz: 5 * GAL },
  { key: "sink", emoji: "🍽️", one: "full kitchen sink", many: "full kitchen sinks", oz: 6 * GAL },
  { key: "horse", emoji: "🐎", one: "horse's daily drink", many: "horses' daily drinks", oz: 10 * GAL },
  { key: "human", emoji: "🧍", one: "entire adult human's worth of body water", many: "adult humans' worth of body water", oz: 11 * GAL },
  { key: "gastank", emoji: "⛽", one: "car gas tank", many: "car gas tanks", oz: 14 * GAL },
  { key: "keg", emoji: "🍻", one: "full-size keg", many: "full-size kegs", oz: 15.5 * GAL },
  { key: "laundry", emoji: "🧺", one: "load of laundry", many: "loads of laundry", oz: 20 * GAL },
  { key: "shower", emoji: "🧼", one: "long hot shower", many: "long hot showers", oz: 21 * GAL },
  { key: "cow", emoji: "🐄", one: "dairy cow's daily drink", many: "dairy cows' daily drinks", oz: 30 * GAL },
  { key: "camel", emoji: "🐫", one: "thirsty camel refill", many: "thirsty camel refills", oz: 30 * GAL },
  { key: "bathtub", emoji: "🛁", one: "bathtub", many: "bathtubs", oz: 40 * GAL },
  { key: "elephant", emoji: "🐘", one: "elephant's daily drink", many: "elephants' daily drinks", oz: 50 * GAL },
  { key: "heater", emoji: "🔥", one: "home water heater", many: "home water heaters", oz: 50 * GAL },
  { key: "aquarium", emoji: "🐡", one: "big home aquarium", many: "big home aquariums", oz: 55 * GAL },
  { key: "barrel", emoji: "🛢️", one: "rain barrel", many: "rain barrels", oz: 55 * GAL },
  { key: "kiddie", emoji: "🛟", one: "kiddie pool", many: "kiddie pools", oz: 100 * GAL },
  { key: "hottub", emoji: "♨️", one: "hot tub", many: "hot tubs", oz: 400 * GAL },
  { key: "firetruck", emoji: "🚒", one: "fire truck tank", many: "fire truck tanks", oz: 500 * GAL },
  { key: "tanker", emoji: "🚛", one: "tanker truck", many: "tanker trucks", oz: 6000 * GAL },
  { key: "pool", emoji: "🏊", one: "backyard pool", many: "backyard pools", oz: 15000 * GAL },
  { key: "olympic", emoji: "🏅", one: "Olympic swimming pool", many: "Olympic swimming pools", oz: 660000 * GAL },
];

const RATES: Rate[] = [
  { key: "niagara", emoji: "🌊", label: "Niagara Falls", ozPerSec: 750000 * GAL },
  { key: "hydrant", emoji: "🧯", label: "an open fire hydrant", ozPerSec: (1000 * GAL) / 60 },
  { key: "hose", emoji: "🌱", label: "a garden hose", ozPerSec: (10 * GAL) / 60 },
  { key: "faucet", emoji: "🚰", label: "a kitchen faucet", ozPerSec: (2 * GAL) / 60 },
];

const WEIGHTS: Weight[] = [
  { key: "cat", emoji: "🐈", label: "a house cat", lb: 10 },
  { key: "bowling", emoji: "🎳", label: "a bowling ball", lb: 14 },
  { key: "retriever", emoji: "🐕", label: "a golden retriever", lb: 65 },
  { key: "kangaroo", emoji: "🦘", label: "a kangaroo", lb: 120 },
  { key: "lineman", emoji: "🏈", label: "an NFL lineman", lb: 315 },
  { key: "piano", emoji: "🎹", label: "a grand piano", lb: 990 },
  { key: "polar", emoji: "🐻‍❄️", label: "a polar bear", lb: 1000 },
  { key: "cowwt", emoji: "🐮", label: "a dairy cow", lb: 1500 },
  { key: "car", emoji: "🚗", label: "a midsize car", lb: 3500 },
  { key: "rhino", emoji: "🦏", label: "a rhino", lb: 5000 },
  { key: "elephantwt", emoji: "🐘", label: "an African elephant", lb: 13000 },
];

const HEIGHTS: Height[] = [
  { key: "hoop", emoji: "🏀", label: "a basketball hoop", ft: 10 },
  { key: "giraffe", emoji: "🦒", label: "a giraffe", ft: 18 },
  { key: "house", emoji: "🏠", label: "a two-story house", ft: 25 },
  { key: "goalpost", emoji: "🏟️", label: "an NFL goalpost", ft: 45 },
  { key: "liberty", emoji: "🗽", label: "the Statue of Liberty", ft: 305 },
  { key: "eiffel", emoji: "🗼", label: "the Eiffel Tower", ft: 1083 },
  { key: "empire", emoji: "🏙️", label: "the Empire State Building", ft: 1454 },
  { key: "burj", emoji: "🌆", label: "the Burj Khalifa", ft: 2717 },
  { key: "everest", emoji: "🏔️", label: "Mount Everest", ft: 29032 },
];

const fmt = (n: number) => {
  if (n >= 100) return Math.round(n).toLocaleString();
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
};

/** Every comparison that reads naturally for this amount. */
export function allFacts(oz: number, people: number): FunFact[] {
  if (oz <= 0) return [];
  const out: FunFact[] = [];
  for (const v of VOLUMES) {
    const n = oz / v.oz;
    if (n < 0.5 || n > 2000) continue;
    const half = n < 1;
    const text = half ? `About ${Math.round(n * 100)}% of a ${v.one}` : n < 1.15 ? `A whole ${v.one}` : `${fmt(n)} ${v.many}`;
    out.push({ key: v.key, emoji: v.emoji, text: text + (v.note ? ` ${v.note}` : ""), family: `v${v.oz}`, nice: n >= 1 && n <= 150 });
  }
  for (const r of RATES) {
    const s = oz / r.ozPerSec;
    let t: string | null = null;
    if (s < 0.001) continue;
    if (s < 1) t = `${fmt(s * 1000)} milliseconds`;
    else if (s < 120) t = `${fmt(s)} seconds`;
    else if (s < 7200) t = `${fmt(s / 60)} minutes`;
    else if (s < 86400 * 3) t = `${fmt(s / 3600)} hours`;
    if (t) out.push({ key: r.key, emoji: r.emoji, text: `${r.label[0].toUpperCase()}${r.label.slice(1)} running for ${t}` });
  }
  const lb = oz * 0.0652; // a fluid ounce of water weighs ~1.04 oz
  for (const w of WEIGHTS) {
    const n = lb / w.lb;
    if (n < 0.8 || n > 50) continue;
    out.push({ key: w.key, emoji: w.emoji, text: n < 1.2 ? `Weighs about as much as ${w.label}` : `Weighs as much as ${fmt(n)} × ${w.label.replace(/^(a|an|the) /, "")}`, detail: `${fmt(lb)} lb of water` });
  }
  const stackFt = (oz / 16.9) * (8.5 / 12); // standard bottles, stacked end to end
  for (const h of HEIGHTS) {
    const n = stackFt / h.ft;
    if (n < 1 || n > 20) continue;
    out.push({ key: h.key, emoji: h.emoji, text: n < 1.3 ? `Stacked as bottles, taller than ${h.label}` : `Stacked as bottles, ${fmt(n)}× as tall as ${h.label}`, detail: `${fmt(stackFt)} ft of water bottles` });
  }
  const days = oz / 100;
  if (days >= 1) out.push({ key: "hydrate", emoji: "🫶", text: days < 60 ? `Enough to hydrate one person for ${fmt(days)} days` : `Enough to hydrate one person for ${fmt(days / 30.4)} months` });
  if (people > 1) {
    const each = oz / people / 16.9;
    if (each >= 1) out.push({ key: "each", emoji: "🙌", text: `${fmt(each)} water bottles per member` });
  }
  return out;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Deterministic daily shuffle so facts rotate between days, groups and periods without flickering. */
export function pickFacts(oz: number, people: number, seed: string): FunFact[] {
  const facts = allFacts(oz, people);
  const shuffled = facts
    .map((f) => ({ f, r: hash(`${seed}:${f.key}`) }))
    .sort((a, b) => Number(b.f.nice !== false) - Number(a.f.nice !== false) || a.r - b.r)
    .map((x) => x.f);
  // Same-size comparisons (gallon jug vs goldfish bowl) go to the back so neighbours always differ.
  const seen = new Set<string>(), first: FunFact[] = [], later: FunFact[] = [];
  for (const f of shuffled) {
    const fam = f.family ?? f.key;
    (seen.has(fam) ? later : first).push(f);
    seen.add(fam);
  }
  return [...first, ...later];
}
