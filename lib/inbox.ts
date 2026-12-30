"use client";
import { useSyncExternalStore } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";

export type InboxItem = {
  kind: string; ref: string; title: string | null; body: string | null; url: string | null; at: string;
  actionable: boolean; unread: boolean; actor: { id: string; name: string; avatar_url: string | null } | null;
};
type State = {
  items: InboxItem[] | null;
  /** Requests that need an answer. Looking at them doesn't clear them; only answering does. */
  requests: InboxItem[];
  /** Everything else that's new since the inbox was last opened. */
  updates: number;
  open: boolean;
  failed: boolean;
};

/** One inbox for the whole app: the bell, the Crew tab and Home always agree. Sign-out reloads the app, which clears it. */
const EMPTY: State = { items: null, requests: [], updates: 0, open: false, failed: false };
let state = EMPTY;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const withItems = (items: InboxItem[]) => ({ items, requests: items.filter((i) => i.actionable) });
const keyOf = (i: InboxItem) => i.kind + i.ref;

let known: Set<string> | null = null; // requests already on screen or announced; null until the first load
let onArrive: ((fresh: InboxItem[]) => void) | null = null;
/** Called with requests that arrive while the app is in use (not the ones already waiting when it opened). */
export function onRequestArrive(f: (fresh: InboxItem[]) => void) {
  onArrive = f;
  return () => { if (onArrive === f) onArrive = null; };
}

let seq = 0;
/** Returns false if it failed; the last inbox we loaded stays up. */
export async function loadInbox(): Promise<boolean> {
  const n = ++seq;
  const { data, error } = await sb.rpc("get_inbox");
  if (n !== seq) return !error; // a newer load owns the result
  if (error || !data) { set({ failed: true }); return false; }
  const items = data.items as InboxItem[];
  set({ ...withItems(items), updates: items.filter((i) => i.unread && !i.actionable).length, failed: false });
  // While hidden, leave arrivals unannounced: the load on return picks them up.
  if (known && document.visibilityState !== "visible") return true;
  const fresh = known ? state.requests.filter((i) => !known!.has(keyOf(i))) : [];
  known = new Set([...(known ?? []), ...state.requests.map(keyOf)]);
  if (fresh.length && !state.open) onArrive?.(fresh);
  return true;
}

export async function openInbox() {
  set({ open: true });
  // Load first, so what's new still shows its dot, then mark it seen.
  if (!(await loadInbox())) return;
  set({ updates: 0 });
  await sb.rpc("mark_inbox_seen");
}
export const closeInbox = () => set({ open: false });

/** Drops an answered request right away; an older load still in flight can't bring it back. */
export function dropRequest(i: InboxItem) {
  seq++;
  set(withItems((state.items ?? []).filter((x) => keyOf(x) !== keyOf(i))));
}

let poll: ReturnType<typeof setInterval> | undefined;
const onVisible = () => { if (document.visibilityState === "visible") void loadInbox(); };
function subscribe(l: () => void) {
  if (!listeners.size) {
    poll = setInterval(loadInbox, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    setTimeout(loadInbox, 0);
  }
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    clearInterval(poll);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onVisible);
  };
}
export const useInbox = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);
