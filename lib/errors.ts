const GENERIC_ERROR = "Something went wrong. Try again.";
const OFFLINE_ERROR = "Couldn't reach Fathom. Check your connection and try again.";

/**
 * Turn any thrown or returned error into copy that is safe to show (0101).
 * Network failures, expired sessions and raw Postgres or PostgREST text are mapped; messages our own
 * functions raise for users (P0001, 22023, and full sentences such as the suspension notice) pass through.
 */
export function errorText(e: unknown) {
  if (typeof e === "string") e = { message: e };
  if (!e || typeof e !== "object" || !("message" in e)) return GENERIC_ERROR;
  const m = String((e as { message: unknown }).message ?? "");
  const code = "code" in e && typeof (e as { code: unknown }).code === "string" ? (e as { code: string }).code : "";
  // Raw fetch failures ("TypeError: Failed to fetch", Safari's "Load failed") mean the device is offline.
  if (/failed to fetch|load failed|networkerror|network request failed|failed to send a request/i.test(m)) return OFFLINE_ERROR;
  if (/jwt|token is expired|invalid claim/i.test(m) || code === "PGRST301" || code === "PGRST303") return "Your session expired. Sign in again.";
  if (/edge function returned/i.test(m)) return GENERIC_ERROR;
  if (code.startsWith("PGRST")) return GENERIC_ERROR;
  if (/^[0-9A-Z]{5}$/.test(code)) {
    if (code === "P0001" || code === "22023") return m || GENERIC_ERROR;
    // Time guard on water_entries: the device clock is far off, or the log is older than 72 h (0079).
    if (code === "23514" && /entry time/i.test(m)) return "Check your phone's date and time, then try again. Logs can go back up to 3 days.";
    // Intentional sentences (e.g. "Your account is suspended ...", "Sign in again.") keep their wording.
    const sentence = /^[A-Z][^"\\(){}]*[.?]$/.test(m) && !/permission denied|row-level security|violates|syntax|function |relation |column /i.test(m);
    if (sentence) return m;
    if (code === "28000") return "Your session expired. Sign in again.";
    return GENERIC_ERROR;
  }
  return m || GENERIC_ERROR;
}

/**
 * Supabase Auth (GoTrue) errors as safe copy (0068). auth-js returns network failures as AuthRetryableFetchError
 * (status 0, "Failed to fetch"), and 5xx bodies or database errors arrive as raw text.
 * Validation messages written for people (weak password, invalid email) still pass through.
 */
export function authErrorText(e: unknown) {
  if (!e || typeof e !== "object") return GENERIC_ERROR;
  const err = e as { status?: number; code?: string; message?: string; name?: string };
  const m = String(err.message ?? "");
  const code = String(err.code ?? "");
  if (err.status === 0 || /failed to fetch|load failed|networkerror|network request failed/i.test(m)) return OFFLINE_ERROR;
  if (err.status === 429 || /rate_limit/.test(code) || /rate limit|security purposes/i.test(m)) return "Too many tries. Wait a minute and try again.";
  if (code === "user_already_exists" || code === "email_exists" || /already registered/i.test(m)) return "That email already has an account. Log in instead.";
  if (code === "unexpected_failure" || (err.status ?? 0) >= 500 || /database error|internal server error|^HTTP \d+/i.test(m)) return "Something went wrong on our side. Try again.";
  return errorText(e);
}
