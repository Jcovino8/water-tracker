"use client";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

// In-memory only. Sign-out does a full page load, which clears it.
const store = new Map<string, unknown>();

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
