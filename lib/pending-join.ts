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

// A friend invite link (/social?add=username, 0156) opened while signed out, kept the same way as a group code.
const ADD_KEY = "fathom:pendingAdd";

export function normalizeAddUsername(v: string | null | undefined): string | null {
  const u = (v ?? "").trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{3,30}$/.test(u) ? u : null;
}

export function savePendingAdd(username: string | null | undefined) {
  const u = normalizeAddUsername(username);
  if (!u) return;
  try { window.localStorage.setItem(ADD_KEY, JSON.stringify({ u, t: Date.now() })); } catch { /* storage disabled */ }
}

/** Returns and clears the pending username (expired ones are dropped). */
export function takePendingAdd(): string | null {
  try {
    const raw = window.localStorage.getItem(ADD_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(ADD_KEY);
    const { u, t } = JSON.parse(raw) as { u?: string; t?: number };
    return t && Date.now() - t < TTL_MS ? normalizeAddUsername(u) : null;
  } catch { return null; }
}
