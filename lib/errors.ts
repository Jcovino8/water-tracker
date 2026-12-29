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
    // Intentional sentences (e.g. "Your account is suspended ...", "Sign in again.") keep their wording.
    const sentence = /^[A-Z][^"\\(){}]*[.?]$/.test(m) && !/permission denied|row-level security|violates|syntax|function |relation |column /i.test(m);
    if (sentence) return m;
    if (code === "28000") return "Your session expired. Sign in again.";
    return GENERIC_ERROR;
  }
  return m || GENERIC_ERROR;
}
