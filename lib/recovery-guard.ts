/**
 * A password-reset link adopted in a browser that had no session (0133) is only good for /reset-password.
 * Anyone can mail themselves a genuine reset link and hand it to someone else, so until the reset is finished the
 * app shell signs that session out instead of opening the app as that account. localStorage, like the session.
 */
const KEY = "fathom_recovery_only";

export function markRecoveryOnly(userId: string) {
  try { localStorage.setItem(KEY, userId); } catch {}
}

export function clearRecoveryOnly() {
  try { localStorage.removeItem(KEY); } catch {}
}

function amrMethods(accessToken: string): string[] {
  try {
    const b64 = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { amr?: { method: string }[] };
    return (claims.amr ?? []).map((m) => m.method);
  } catch { return []; }
}

/** True while this is still the link-adopted session for the marked user (a normal login has amr password). */
export function isRecoveryOnly(session: { access_token: string; user: { id: string } }): boolean {
  let marked: string | null = null;
  try { marked = localStorage.getItem(KEY); } catch {}
  if (!marked) return false;
  const m = amrMethods(session.access_token);
  if (marked !== session.user.id || !m.some((x) => x === "recovery" || x === "otp") || m.includes("password")) {
    clearRecoveryOnly();
    return false;
  }
  return true;
}
