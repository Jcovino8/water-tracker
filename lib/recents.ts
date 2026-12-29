import type { DrinkType } from "@/lib/tally";

/** Last 5 unique drinks logged (oz + drink type), most recent first. Least recently used falls off. */
export type Recent = { oz: number; drink: DrinkType; /** Drink-database pick */ name?: string; code?: string; /** Supplement keys added to it, e.g. ["creatine"] */ supps?: string[] };
const KEY = "fathom.recents.v1";
export const MAX_RECENTS = 5;

export function readRecents(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(v)) return v.filter((r) => r && typeof r.oz === "number" && typeof r.drink === "string").slice(0, MAX_RECENTS);
  } catch {}
  try { // first run: seed from the old customizable shortcuts
    const s = JSON.parse(localStorage.getItem("fathom.shortcuts.v1") ?? "null");
    if (Array.isArray(s)) return s.slice(0, MAX_RECENTS);
  } catch {}
  return [{ oz: 8, drink: "water" }];
}

export function pushRecent(oz: number, drink: DrinkType = "water", name?: string, code?: string, supplements: string[] = []) {
  if (typeof window === "undefined") return;
  const supps = [...new Set(supplements)].sort();
  const item: Recent = { oz, drink, ...(code ? { name, code } : {}), ...(supps.length ? { supps } : {}) };
  const key = (r: Recent) => `${r.oz}|${r.drink}|${r.code ?? ""}|${(r.supps ?? []).join(",")}`;
  const next = [item, ...readRecents().filter((r) => key(r) !== key(item))].slice(0, MAX_RECENTS);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  window.dispatchEvent(new Event("tally:recents"));
}

/** A supplement added after logging (home Supplements row) joins the matching recent, so "+8 oz + Creatine" can be tapped again. */
export function addSuppToRecent(oz: number, drink: DrinkType = "water", supp: string) {
  if (typeof window === "undefined") return;
  const list = readRecents();
  const i = list.findIndex((r) => r.oz === oz && r.drink === drink && !r.code && !(r.supps ?? []).includes(supp));
  if (i < 0) return;
  const supps = [...(list[i].supps ?? []), supp].sort();
  const item: Recent = { ...list[i], supps };
  const key = (r: Recent) => `${r.oz}|${r.drink}|${r.code ?? ""}|${(r.supps ?? []).join(",")}`;
  const next = [item, ...list.filter((r, j) => j !== i && key(r) !== key(item))].slice(0, MAX_RECENTS);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  window.dispatchEvent(new Event("tally:recents"));
}
