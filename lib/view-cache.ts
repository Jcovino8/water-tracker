"use client";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

// In-memory only. Sign-out does a full page load, which clears it.
const store = new Map<string, unknown>();
const visited = new Set<string>();

export const readView = <T,>(key: string) => store.get(key) as T | undefined;
export const hasView = (key: string) => store.has(key);
export const putView = (key: string, value: unknown) => { store.set(key, value); };
export const dropViews = (prefix: string) => { for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k); };

/** Tabs already opened since launch: rings and bars fill once, then sit still when you come back. */
export const markVisited = (path: string) => { visited.add(path); };
export const wasVisited = (path: string | null) => !!path && visited.has(path);

/** Home tells the launch screen it has something to show. */
export const HOME_READY = "fathom:home-ready";

/** useState that remembers its last value across visits, so returning to a tab paints instantly while it refreshes. */
export function useCachedState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => (store.has(key) ? (store.get(key) as T) : initial));
  const set = useCallback<Dispatch<SetStateAction<T>>>((x) => {
    setV((prev) => {
      const next = typeof x === "function" ? (x as (p: T) => T)(prev) : x;
      store.set(key, next);
      return next;
    });
  }, [key]);
  return [v, set];
}
