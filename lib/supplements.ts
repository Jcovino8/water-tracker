import { browserSupabase as sb } from "@/lib/supabase-browser";
import type { MojiName } from "@/components/tallymoji";

/** Common daily supplements people stir into water. Keys match the database (supplement_label). */
export const SUPPLEMENTS: { key: string; label: string; moji: MojiName }[] = [
  { key: "creatine", label: "Creatine", moji: "scoop" },
  { key: "electrolyte_mix", label: "Electrolytes", moji: "bolt" },
  { key: "greens", label: "Greens", moji: "sparkle" },
  { key: "reds", label: "Reds", moji: "heart" },
  { key: "collagen", label: "Collagen", moji: "shield" },
  { key: "fiber", label: "Fiber", moji: "wave" },
  { key: "magnesium", label: "Magnesium", moji: "moon" },
  { key: "vitamin_c", label: "Vitamin C", moji: "sun" },
  { key: "pre_workout", label: "Pre-workout", moji: "rocket" },
  { key: "protein", label: "Protein", moji: "dumbbell" },
];
export const supplementInfo = (key: string) => SUPPLEMENTS.find((s) => s.key === key);

export async function setMySupplements(keys: string[]): Promise<string[]> {
  const { data, error } = await sb.rpc("set_my_supplements", { p_keys: keys });
  if (error) throw error;
  return (data as string[]) ?? [];
}
/** Add or remove a supplement on one log. No daily limit. */
export async function setEntrySupplement(entryId: string, key: string, on: boolean) {
  const { data, error } = await sb.rpc("set_entry_supplement", { p_entry_id: entryId, p_key: key, p_on: on });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error || "Couldn't update that log.");
}
export async function fetchSupplementsToday(): Promise<string[]> {
  const { data, error } = await sb.rpc("get_supplements_today");
  if (error) return [];
  return (data as string[]) ?? [];
}
/** Supplement keys attached to a log. */
export const entrySupplements = (e: { additions?: { addition_name: string; addition_type?: string }[] }) =>
  (e.additions ?? []).map((a) => a.addition_type ?? SUPPLEMENTS.find((s) => s.label === a.addition_name)?.key).filter((k): k is string => !!k && !!supplementInfo(k));

export type SupplementStats = Record<string, { usual_minute: number | null; days_14: number; today: boolean }>;
/** When each supplement usually gets logged (needs 3+ days) and how many of the last 14 days had it. */
export async function fetchSupplementStats(): Promise<SupplementStats> {
  const { data, error } = await sb.rpc("get_supplement_stats");
  if (error) throw error;
  return (data as SupplementStats) ?? {};
}
