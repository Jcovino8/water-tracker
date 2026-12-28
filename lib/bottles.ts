import { track } from "@/lib/analytics";
import { browserSupabase as sb } from "@/lib/supabase-browser";

export type Bottle = { id: string; name: string; size_oz: number; is_primary: boolean; created_at: string };

export async function fetchBottles(): Promise<Bottle[]> {
  const { data, error } = await sb.from("bottles").select("id, name, size_oz, is_primary, created_at").order("created_at");
  if (error) throw error;
  return (data ?? []).map((b) => ({ ...b, size_oz: Number(b.size_oz) }));
}

export const primaryOf = (list: Bottle[]) => list.find((b) => b.is_primary) ?? list[0] ?? null;

export async function saveBottle(b: { id?: string | null; name: string; size_oz: number; primary?: boolean }) {
  const { error } = await sb.rpc("save_bottle", { p_id: b.id ?? null, p_name: b.name, p_size: b.size_oz, p_primary: !!b.primary });
  if (error) throw error;
  if (!b.id) track("bottle_added", { oz: b.size_oz });
  window.dispatchEvent(new Event("tally:bottles"));
}

export async function setPrimaryBottle(id: string) {
  const { error } = await sb.rpc("set_primary_bottle", { p_id: id });
  if (error) throw error;
  track("primary_bottle_switched");
  window.dispatchEvent(new Event("tally:bottles"));
}

export async function deleteBottle(id: string) {
  const { error } = await sb.rpc("delete_bottle", { p_id: id });
  if (error) throw error;
  window.dispatchEvent(new Event("tally:bottles"));
}
