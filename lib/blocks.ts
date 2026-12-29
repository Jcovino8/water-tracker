import { browserSupabase as sb } from "@/lib/supabase-browser";
import { useCachedState } from "@/lib/view-cache";

let cache: Promise<Set<string>> | null = null;
/** IDs of people the signed-in user has blocked. Cached per page load. */
export function fetchBlocked(): Promise<Set<string>> {
  cache ??= Promise.resolve(sb.from("user_blocks").select("blocked_id"))
    .then(({ data }) => new Set((data ?? []).map((r: { blocked_id: string }) => r.blocked_id)))
    .catch(() => new Set<string>());
  return cache;
}
export async function blockUser(id: string) {
  const { error } = await sb.rpc("block_user", { p_user: id });
  if (error) throw error;
  cache = null;
  window.dispatchEvent(new Event("tally:blocks"));
}
export async function unblockUser(id: string) {
  const { error } = await sb.rpc("unblock_user", { p_user: id });
  if (error) throw error;
  cache = null;
  window.dispatchEvent(new Event("tally:blocks"));
}

import { useEffect } from "react";
/** Live set of blocked user IDs (updates after block/unblock). */
const NONE: Set<string> = new Set();
export function useBlocked(): Set<string> {
  const [set, setSet] = useCachedState<Set<string>>("blocked", NONE);
  useEffect(() => {
    let live = true;
    const load = () => fetchBlocked().then((s) => { if (live) setSet(s); });
    load();
    window.addEventListener("tally:blocks", load);
    return () => { live = false; window.removeEventListener("tally:blocks", load); };
  }, [setSet]);
  return set;
}
