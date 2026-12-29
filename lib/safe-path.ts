/**
 * A same-site relative path (pathname + search + hash), or the fallback.
 * Resolving against a dummy origin catches "//host", "/\t/host" (the URL parser strips tabs and newlines),
 * "\/host" and "javascript:" because anything that leaves the origin is rejected.
 */
export function safePath(p: string | null | undefined, fallback: string): string;
export function safePath(p: string | null | undefined, fallback?: null): string | null;
export function safePath(p: string | null | undefined, fallback: string | null = null): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || /[\u0000-\u001F\u007F\\]/.test(p)) return fallback;
  try {
    const base = "https://x.invalid";
    const u = new URL(p, base);
    if (u.origin !== base) return fallback;
    return u.pathname + u.search + u.hash;
  } catch { return fallback; }
}
