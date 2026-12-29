// Birthday helpers. Dates are plain YYYY-MM-DD in the person's own calendar, so no time zone math.
export const MIN_AGE = 13;
export const UNDERAGE_COPY = "You need to be 13 or older to use Fathom.";

/** Whole years old today, or null when the date isn't real. */
export function ageFrom(birthDate: string | null | undefined, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const real = new Date(y, mo - 1, d);
  if (y < 1900 || real.getMonth() !== mo - 1 || real.getDate() !== d || real > now) return null;
  const hadBirthday = now.getMonth() + 1 > mo || (now.getMonth() + 1 === mo && now.getDate() >= d);
  return now.getFullYear() - y - (hadBirthday ? 0 : 1);
}

/** Today as YYYY-MM-DD, the latest date a birthday field accepts. */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
