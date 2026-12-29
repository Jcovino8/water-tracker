import type { DrinkType } from "@/lib/tally";

/** Last 5 unique drinks logged (oz + drink type), most recent first. Least recently used falls off. */
export type Recent = { oz: number; drink: DrinkType; /** Drink-database pick */ name?: string; code?: string };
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

export function pushRecent(oz: number, drink: DrinkType = "water", name?: string, code?: string) {
  if (typeof window === "undefined") return;
  const item: Recent = code ? { oz, drink, name, code } : { oz, drink };
  const next = [item, ...readRecents().filter((r) => !(r.oz === oz && r.drink === drink && (r.code ?? "") === (code ?? "")))].slice(0, MAX_RECENTS);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  window.dispatchEvent(new Event("tally:recents"));
}
