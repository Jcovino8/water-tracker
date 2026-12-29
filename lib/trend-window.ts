import type { DayTotal, Overview } from "@/lib/tally";

/** Monday = 0. */
export const weekdayIndex = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

/** Splits a 2N-day overview into the window Trends shows and the equal window before it (null when there isn't enough).
 *  "This week" is Monday to today (same as Home's chart), compared with the same days last week. */
export function trendWindow(o: Overview, range: string): { data: Overview; prior: DayTotal[] | null } {
  const n = Number(range);
  const k = range === "7" ? weekdayIndex(o.today) + 1 : n;
  const cur = o.daily.slice(-k);
  const base = range === "7" ? o.daily.slice(-(k + 7), -7) : o.daily.slice(-2 * n, -n);
  return {
    data: { ...o, daily: cur, frozen_days: o.frozen_days?.filter((f) => f >= cur[0]?.date) },
    prior: o.daily.length >= k + (range === "7" ? 7 : n) ? base : null,
  };
}
