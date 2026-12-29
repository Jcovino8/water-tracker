"use client";

// A group invite code opened while signed out (0085). Kept in localStorage for a day so it survives login, signup,
// email confirmation in a new tab, and OAuth, then the app shell reopens /social?join=CODE once there's a session.
const KEY = "fathom_pending_join";
const TTL_MS = 24 * 3600_000;

export function normalizeJoinCode(v: string | null | undefined): string | null {
  const c = (v ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{8}$/.test(c) ? c : null;
}

export function savePendingJoin(code: string | null | undefined) {
  const c = normalizeJoinCode(code);
  if (!c) return;
  try { window.localStorage.setItem(KEY, JSON.stringify({ c, t: Date.now() })); } catch { /* storage disabled */ }
}

/** Returns and clears the pending code (expired codes are dropped). */
export function takePendingJoin(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    window.localStorage.removeItem(KEY);
    const { c, t } = JSON.parse(raw) as { c?: string; t?: number };
    return t && Date.now() - t < TTL_MS ? normalizeJoinCode(c) : null;
  } catch { return null; }
}
