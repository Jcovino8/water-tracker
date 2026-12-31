import { pushRecent } from "@/lib/recents";
import type { Nutrition } from "@/lib/drink-db";
import { track } from "@/lib/analytics";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { supplementInfo } from "@/lib/supplements";
import { ageFrom } from "@/lib/age";
import { saveWaterToHealth } from "@/lib/native";
import { errorText } from "@/lib/errors";
export { errorText };
import type { MojiName } from "@/components/tallymoji";
import type { HealthDay } from "@/lib/benefits";

/** The device's own time zone, read live so a web view that stays open across a flight follows the new zone (0102). */
export function deviceTZ(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York"; } catch { return "America/New_York"; }
}

let syncedTZ: string | null = null;

/**
 * Keep the profile's time zone in sync with the device so server-side days (local_day, overview) match.
 * Resolves true when the zone changed since the last successful sync. Bounded so a hung request never blocks launch.
 */
export async function syncTimezone(): Promise<boolean> {
  const tz = deviceTZ();
  if (tz === syncedTZ) return false;
  try {
    const call = Promise.resolve(sb.rpc("set_my_timezone", { p_tz: tz })).then(({ error }) => !error);
    const ok = await Promise.race([call, new Promise<boolean>((r) => setTimeout(() => r(false), 3000))]);
    if (!ok) return false;
    const changed = syncedTZ !== null;
    syncedTZ = tz;
    return changed;
  } catch { return false; /* non-critical */ }
}

// ---------------------------------------------------------------- types
export type Settings = {
  daily_goal_oz: number;
  bottle_size_oz: number;
  wake_time: string; // HH:MM
  sleep_time: string; // HH:MM
  favorite_drinks: FavoriteDrink[];
  takes_creatine: boolean | null; // null = not asked yet
  creatine_grams: number;
  /** Daily supplements the user mixes into water (keys from lib/supplements). */
  supplements: string[];
  quick_amounts: number[];
};
export const DEFAULT_QUICK_AMOUNTS = [8, 12, 16.9, 20, 32];
export type FavoriteDrink = { key: string; name: string; amountOz: number };

export type Profile = {
  id: string;
  username: string | null;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  friends_can_view_summary: boolean;
  gender: string | null;
  height_inches: number | null;
  weight_lbs: number | null;
  /** YYYY-MM-DD. Only the owner can read it. */
  birth_date: string | null;
  created_at: string;
};

export type Entry = {
  id: string;
  amount_oz: number;
  source: "nfc" | "manual";
  bottle_name: string | null;
  drink_type?: DrinkType | null;
  volume_oz?: number | null;
  /** From the drink database, for this amount */
  sugar_g?: number | null;
  caffeine_mg?: number | null;
  sodium_mg?: number | null;
  created_at: string;
  additions?: { id: string; addition_name: string; addition_type?: string }[];
  pending?: boolean;
};

export type DayTotal = { date: string; oz: number; logs: number; goal: number };
export type Adjustment = { id: string; kind: "heat" | "workout" | "alcohol" | "recovery" | "catchup" | "caffeine" | "sugar"; oz: number; detail: { high_f?: number; minutes?: number; intensity?: string; activity?: string; drinks?: number; source?: string; recovery?: number; sleep_hours?: number; yesterday_oz?: number; yesterday_goal?: number; servings?: number; sugar_g?: number; dismissed?: boolean } };
export type Overview = {
  today: string;
  goal_oz: number;
  today_goal_oz: number;
  timezone: string;
  today_adjustments: Adjustment[];
  today_oz: number;
  lifetime_oz: number;
  total_logs: number;
  nfc_logs: number;
  active_days: number;
  goal_days: number;
  current_streak: number;
  best_streak: number;
  best_day: { date: string; oz: number } | null;
  first_day: string | null;
  daily: DayTotal[];
  /** Streak freezes banked at the end of the current run, 0-2 (0031). Optional so older servers still parse. */
  freezes_banked?: number;
  /** Days in the last 30 that a freeze covered. They keep the streak going but aren't goal days. */
  frozen_days?: string[];
};

export type CrewPerson = {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
};
export type Crew = {
  days: number;
  leaderboard: (CrewPerson & { is_me: boolean; oz: number | null; goal_oz: number | null; pct: number | null })[];
  friends: (CrewPerson & { friendship_id: string })[];
  incoming: (CrewPerson & { friendship_id: string; created_at: string })[];
  outgoing: (CrewPerson & { friendship_id: string })[];
  groups: { id: string; name: string; description: string | null; join_code: string; is_owner: boolean; member_count: number }[];
};

type RpcResult = { ok: boolean; error?: string; [k: string]: unknown };

// ---------------------------------------------------------------- format
export function fmtOz(oz: number, digits = 0) {
  const v = Math.round(oz * 10 ** digits) / 10 ** digits;
  return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}
export function fmtGal(oz: number) {
  return (Math.round((oz / 128) * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 });
}
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: deviceTZ() });
}
export function fmtDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", opts);
}
export function todayLabel() {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: deviceTZ() });
}
export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
}
/** Today's date (YYYY-MM-DD) in the device time zone; matches water_entries.local_day after syncTimezone. */
export function todayYMD() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: deviceTZ(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
/** Start of "today" (local midnight in the device time zone) as an ISO instant. DST-safe (0045a). */
export function startOfTodayISO(now = new Date()) {
  const tz = deviceTZ();
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const fields = (d: Date) => fmt.formatToParts(d).reduce<Record<string, number>>((a, p) => (p.type !== "literal" && (a[p.type] = Number(p.value)), a), {});
  // Offset (wall clock minus UTC) at an instant.
  const offset = (d: Date) => { const f = fields(d); return Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second) - Math.floor(d.getTime() / 1000) * 1000; };
  const t = fields(now);
  const wallMidnight = Date.UTC(t.year, t.month - 1, t.day);
  // Two passes: guess with the offset now, then correct with the offset at the guess (handles a DST change since midnight).
  let guess = wallMidnight - offset(now);
  guess = wallMidnight - offset(new Date(guess));
  return new Date(guess).toISOString();
}
/** Current wall-clock time in New York as a Date whose local fields match. */
export function nowInTZ() {
  return new Date(new Date().toLocaleString("en-US", { timeZone: deviceTZ() }));
}


// ---------------------------------------------------------------- auth
export async function getUserId() {
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? null;
}

// ---------------------------------------------------------------- reads
const hhmm = (t: string | null | undefined, d: string) => (t ? t.slice(0, 5) : d);

export async function fetchSettings(): Promise<Settings> {
  const uid = await getUserId();
  const { data, error } = await sb
    .from("tracker_settings")
    .select("daily_goal_oz, bottle_size_oz, wake_time, sleep_time, favorite_drinks, takes_creatine, creatine_grams, quick_amounts, supplements")
    .eq("id", uid!)
    .maybeSingle();
  if (error) throw error;
  return {
    daily_goal_oz: Number(data?.daily_goal_oz ?? 90),
    bottle_size_oz: Number(data?.bottle_size_oz ?? 25),
    wake_time: hhmm(data?.wake_time, "07:00"),
    sleep_time: hhmm(data?.sleep_time, "23:00"),
    favorite_drinks: Array.isArray(data?.favorite_drinks) ? (data!.favorite_drinks as FavoriteDrink[]) : [],
    takes_creatine: typeof data?.takes_creatine === "boolean" ? data.takes_creatine : null,
    creatine_grams: Number(data?.creatine_grams ?? 5),
    supplements: Array.isArray(data?.supplements) ? (data!.supplements as string[]) : (data?.takes_creatine ? ["creatine"] : []),
    quick_amounts: Array.isArray(data?.quick_amounts) ? (data!.quick_amounts as number[]).map(Number) : DEFAULT_QUICK_AMOUNTS,
  };
}

export async function fetchProfile(): Promise<Profile> {
  const uid = await getUserId();
  const { data, error } = await sb.from("profiles").select("*").eq("id", uid!).single();
  if (error) throw error;
  return data as Profile;
}

/** Lifetime ounces logged by tapping a Fathom tag (the only ounces that earn level points). */
export async function fetchTapOz(): Promise<number> {
  const { data, error } = await sb.rpc("get_my_tap_oz");
  if (error) throw error;
  return Number(data ?? 0);
}

export async function fetchOverview(days = 30): Promise<Overview> {
  const { data, error } = await sb.rpc("get_hydration_overview", { p_days: days });
  if (error) throw error;
  return data as Overview;
}

/** Freeze yesterday if it was missed and a freeze is banked (server decides; idempotent). applied is true only once. */
export async function applyStreakFreeze(): Promise<{ applied: boolean; day?: string }> {
  const { data, error } = await sb.rpc("apply_streak_freeze");
  if (error) throw error;
  return (data ?? { applied: false }) as { applied: boolean; day?: string };
}

export async function fetchTodayEntries(): Promise<Entry[]> {
  const { data, error } = await sb
    .from("water_entries")
    .select("id, amount_oz, source, bottle_name, drink_type, volume_oz, sugar_g, caffeine_mg, sodium_mg, created_at, additions:water_entry_additions(id, addition_name, addition_type)")
    .eq("local_day", todayYMD())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Entry[];
}

export async function fetchCrew(days = 1, groupId: string | null = null): Promise<Crew> {
  const { data, error } = await sb.rpc("get_crew", { p_days: days, p_group_id: groupId });
  if (error) throw error;
  return data as Crew;
}

// ---------------------------------------------------------------- writes
// ---------------------------------------------------------------- offline outbox
type Pending = { id: string; nutrition?: Nutrition; amount_oz: number; bottle_name: string; supplements?: string[]; /** Saved by older versions. */ electrolytes?: boolean; created_at: string; user_id: string; drink_type?: DrinkType };

// Drink types. Research (Beverage Hydration Index, Maughan 2016; Killer 2014 on coffee) finds every one
// of these hydrates about like water at normal volumes, so they all count in full and don't change the goal.
// `group` sets the ring color: water (blue), caffeinated (amber), other drinks (violet).
export type DrinkType = "water" | "sparkling" | "electrolyte" | "tea" | "coffee" | "juice" | "milk" | "soda" | "sports" | "energy";
export type DrinkGroup = "water" | "caffeine" | "other";
export const DRINKS: { type: DrinkType; label: string; emoji: string; moji: MojiName; factor: number; caffeine: number; group: DrinkGroup; note: string }[] = [
  { type: "water", moji: "drop", emoji: "💧", label: "Water", factor: 1, caffeine: 0, group: "water", note: "" },
  { type: "sparkling", moji: "sparkling", emoji: "🫧", label: "Sparkling", factor: 1, caffeine: 0, group: "water", note: "Hydrates just like still water." },
  { type: "electrolyte", moji: "salt", emoji: "🧂", label: "Electrolytes", factor: 1, caffeine: 0, group: "other", note: "Sodium helps you hold on to fluid longer." },
  { type: "sports", moji: "sports", emoji: "🏃", label: "Sports drink", factor: 1, caffeine: 0, group: "other", note: "Hydrates like water. Best during long workouts." },
  { type: "tea", moji: "tea", emoji: "🍵", label: "Tea", factor: 1, caffeine: 0.15, group: "caffeine", note: "Counts in full. Moderate tea hydrates like water." },
  { type: "coffee", moji: "coffee", emoji: "☕", label: "Coffee", factor: 1, caffeine: 0.3, group: "caffeine", note: "Counts in full. Moderate coffee hydrates like water." },
  { type: "milk", moji: "milk", emoji: "🥛", label: "Milk", factor: 1, caffeine: 0, group: "other", note: "One of the most hydrating drinks, thanks to protein and electrolytes." },
  { type: "juice", moji: "juice", emoji: "🧃", label: "Juice", factor: 1, caffeine: 0, group: "other", note: "Hydrates well, but it's high in sugar." },
  { type: "soda", moji: "soda", emoji: "🥤", label: "Soda", factor: 1, caffeine: 0.1, group: "other", note: "Counts in full, but it's high in sugar." },
  { type: "energy", moji: "energy", emoji: "⚡", label: "Energy drink", factor: 1, caffeine: 0.3, group: "caffeine", note: "Counts in full. Go easy on the caffeine." },
];
/** Drinks offered in pickers. Electrolytes stays in DRINKS so older logs still render; Sports drink covers it. */
export const PICKABLE_DRINKS = DRINKS.filter((d) => d.type !== "electrolyte");
export const drinkFactor = (t?: DrinkType) => DRINKS.find((d) => d.type === t)?.factor ?? 1;
export const drinkInfo = (t?: DrinkType | null) => DRINKS.find((d) => d.type === (t ?? "water")) ?? DRINKS[0];
/** Supplements on a queued log, including the electrolytes flag older versions saved. */
const pendingSupplements = (p: Pending) => [...new Set([...(p.supplements ?? []), ...(p.electrolytes ? ["electrolyte_mix"] : [])])].filter((k) => supplementInfo(k));
const OUTBOX = "tally_outbox";
const readOutbox = (): Pending[] => { try { return JSON.parse(localStorage.getItem(OUTBOX) || "[]"); } catch { return []; } };
const writeOutbox = (items: Pending[]) => { localStorage.setItem(OUTBOX, JSON.stringify(items)); window.dispatchEvent(new Event("tally:outbox")); };
const isNetworkError = (e: unknown) =>
  (typeof navigator !== "undefined" && !navigator.onLine) ||
  (e instanceof TypeError) || /fetch|network|load failed/i.test(String((e as { message?: string })?.message ?? ""));

// Expired or missing session: keep the log and retry after the token refreshes.
const isAuthError = (e: unknown) => {
  const x = e as { code?: string; message?: string; status?: number };
  return x?.status === 401 || x?.status === 403 || /^PGRST3/.test(x?.code ?? "") || /jwt/i.test(x?.message ?? "");
};

/** Entries logged offline that haven't reached the server yet (for the current user). */
export function pendingEntries(uid: string): Entry[] {
  return readOutbox().filter((p) => p.user_id === uid).map((p) => ({
    id: p.id, amount_oz: Math.round(p.amount_oz * drinkFactor(p.drink_type) * 10) / 10, source: "manual", bottle_name: p.bottle_name, drink_type: p.drink_type ?? "water", created_at: p.created_at,
    additions: pendingSupplements(p).map((k) => ({ id: `${p.id}-${k}`, addition_name: supplementInfo(k)!.label, addition_type: k })), pending: true,
  }));
}

async function pushEntry(p: Pending) {
  // Client-generated id makes retries idempotent.
  const { error } = await sb.from("water_entries").upsert(
    { id: p.id, user_id: p.user_id, amount_oz: p.amount_oz, source: "manual", bottle_name: p.bottle_name, created_at: p.created_at, drink_type: p.drink_type ?? "water", ...(p.nutrition ?? {}) },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (error) throw error;
  const supps = pendingSupplements(p);
  if (supps.length) {
    const { data: existing } = await sb.from("water_entry_additions").select("addition_type").eq("water_entry_id", p.id);
    const missing = supps.filter((k) => !existing?.some((a) => a.addition_type === k));
    if (missing.length) {
      const { error: addErr } = await sb.from("water_entry_additions").insert(missing.map((k) => ({
        water_entry_id: p.id, user_id: p.user_id, addition_name: supplementInfo(k)!.label, addition_type: k, serving_count: 1,
      })));
      if (addErr) throw addErr;
    }
  }
}

/** Health has no delete, so a log is mirrored only after its Undo window (10 s toast, 0146) has passed;
 *  undoEntry cancels a pending mirror (0144). If the app is killed first, the sample is skipped, never doubled. */
const HEALTH_DELAY_MS = 12_000;
const healthTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** While an Undo for a log is still on screen (paused toast, tag-tap page) its mirror waits (0144 reopen).
 *  A hold that is never released lapses after HOLD_MAX_MS, so a lost callback can't drop the sample. */
const HOLD_MAX_MS = 10 * 60_000;
const healthHolds = new Map<string, ReturnType<typeof setTimeout>>();
const healthDue = new Map<string, () => void>();
/** The amount a pending mirror will write; an edit before it runs changes it (0144 follow-up). */
const healthOz = new Map<string, { oz: number }>();
export function holdHealthMirror(id: string) {
  clearTimeout(healthHolds.get(id));
  healthHolds.set(id, setTimeout(() => releaseHealthMirror(id), HOLD_MAX_MS));
}
export function releaseHealthMirror(id: string) {
  if (!healthHolds.has(id)) return;
  clearTimeout(healthHolds.get(id)); healthHolds.delete(id);
  const run = healthDue.get(id);
  if (run) { healthDue.delete(id); run(); }
}
export function mirrorToHealthLater(oz: number, at?: string, entryId?: string | null) {
  const when = at ?? new Date().toISOString(); // a late mirror still records when it was drunk
  if (!entryId) { void saveWaterToHealth(oz, when, entryId); return; }
  if (healthTimers.has(entryId) || healthDue.has(entryId)) return;
  const rec = { oz };
  healthOz.set(entryId, rec);
  const run = () => { healthOz.delete(entryId); void saveWaterToHealth(rec.oz, when, entryId); };
  healthTimers.set(entryId, setTimeout(() => {
    healthTimers.delete(entryId);
    if (healthHolds.has(entryId)) healthDue.set(entryId, run); else run();
  }, HEALTH_DELAY_MS));
}
function cancelHealthMirror(id: string) {
  const t = healthTimers.get(id);
  if (t) { clearTimeout(t); healthTimers.delete(id); }
  healthDue.delete(id); healthOz.delete(id);
  clearTimeout(healthHolds.get(id)); healthHolds.delete(id);
}

let flushing: Promise<number> | null = null;
/** Sends queued offline entries. Returns how many synced. */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let synced = 0, tooOld = 0, capped = 0, capMsg = "";
    const uid = await getUserId();
    if (!uid) return 0;
    for (const p of readOutbox()) {
      if (p.user_id !== uid) continue; // another account's log on this device: keep it until they sign back in
      if (!readOutbox().some((x) => x.id === p.id)) continue; // undone while this flush was running (0144)
      try {
        await pushEntry(p); synced++; writeOutbox(readOutbox().filter((x) => x.id !== p.id));
        // Mirror to Apple Health only once Fathom has kept the log, so a dropped log leaves no sample behind (0039).
        if ((p.drink_type ?? "water") === "water") mirrorToHealthLater(p.amount_oz, p.created_at, p.id);
      }
      catch (e) {
        if (isNetworkError(e) || isAuthError(e)) { void sb.auth.refreshSession().catch(() => {}); break; } // retry later
        // Rejected by the server (e.g. older than the 72 h window): drop it, and say so.
        writeOutbox(readOutbox().filter((x) => x.id !== p.id));
        const err = e as { code?: string; message?: string };
        if (err?.code === "23514") tooOld++;
        else if (err?.code === "P0001") { capped++; capMsg ||= err.message ?? ""; } // daily cap or hourly limit (0043/0090/0095)
      }
    }
    if (capped) void import("@/components/ui").then((m) => m.toast(`${capped === 1 ? "An offline log wasn't saved." : `${capped} offline logs weren't saved.`}${capMsg ? ` ${capMsg}` : ""}`));
    if (tooOld) void import("@/components/ui").then((m) => m.toast(tooOld === 1 ? "1 offline log was too old to save." : `${tooOld} offline logs were too old to save.`));
    return synced;
  })().finally(() => { flushing = null; });
  return flushing;
}

/** How far back a manual log can be placed (server allows 72 h). */
export const MAX_BACKDATE_MS = 71 * 3600_000;

export async function logWater(amountOz: number, opts: { bottleName?: string; supplements?: string[]; drinkType?: DrinkType; via?: "quick" | "log_screen" | "shortcut"; at?: Date; nutrition?: Nutrition; /** false for saved-bottle logs, which live in the bottle picker instead. */ recent?: boolean } = {}): Promise<{ id: string; queued: boolean }> {
  const uid = await getUserId();
  if (!uid) throw new Error("You're signed out.");
  const amount = Math.round(amountOz * 10) / 10;
  if (!(amount > 0 && amount <= 128)) throw new Error("Enter an amount between 0.1 and 128 oz."); // same limit everywhere (0054)
  // Backdated logs: never in the future, never older than the server's 72 h window (with margin).
  const now = Date.now();
  const at = opts.at ? Math.min(now, Math.max(now - MAX_BACKDATE_MS, opts.at.getTime())) : now;
  const p: Pending = { id: crypto.randomUUID(), user_id: uid, amount_oz: amount, bottle_name: opts.bottleName?.slice(0, 80) || "Water",
    supplements: opts.supplements ?? [], created_at: new Date(at).toISOString(), drink_type: opts.drinkType ?? "water", nutrition: opts.nutrition };
  track("water_logged", { via: opts.via ?? "quick", oz: amount, backdated: at < now - 60_000, drink: p.drink_type ?? "water", supplements: p.supplements?.length ?? 0, offline: typeof navigator !== "undefined" && !navigator.onLine });
  if (opts.recent !== false) pushRecent(amount, p.drink_type ?? "water", opts.nutrition?.product_code ? opts.bottleName : undefined, opts.nutrition?.product_code, p.supplements);
  // Mirror plain water to Apple Health once Fathom has saved the log; queued logs are mirrored by flushOutbox (0039).
  const toHealth = () => { if (p.drink_type === "water") mirrorToHealthLater(p.amount_oz, p.created_at, p.id); };
  if (typeof navigator !== "undefined" && !navigator.onLine) { writeOutbox([...readOutbox(), p]); return { id: p.id, queued: true }; }
  try {
    await pushEntry(p);
    toHealth();
    return { id: p.id, queued: false };
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    writeOutbox([...readOutbox(), p]);
    return { id: p.id, queued: true };
  }
}

export async function deleteEntry(id: string) {
  // If the insert's response was lost, the same entry may also sit in the outbox; drop it so the next flush
  // can't bring the deleted drink back (0113).
  discardPending(id);
  cancelHealthMirror(id); // deleted before its Health copy was written: never write it
  const { error } = await sb.from("water_entries").delete().eq("id", id);
  if (error) throw error;
}

/** Undo for a just-logged drink (0137). A copy still in the outbox is removed locally, so this works offline;
 *  anything that may have reached the server is deleted there too. Throws only if a sent entry couldn't be deleted. */
export async function undoEntry(id: string) {
  cancelHealthMirror(id);
  // An in-flight flush may be inserting this entry right now: let it land first so the delete wins (0144).
  if (flushing) { await flushing.catch(() => 0); cancelHealthMirror(id); } // that flush may have scheduled a mirror
  const queued = readOutbox().some((x) => x.id === id);
  discardPending(id);
  if (queued && typeof navigator !== "undefined" && !navigator.onLine) return;
  try { await deleteEntry(id); } catch (e) { if (!queued) throw e; }
}

export async function updateEntryAmount(id: string, volumeOz: number): Promise<{ amount_oz: number; volume_oz: number }> {
  const { data, error } = await sb.rpc("update_entry_amount", { p_entry_id: id, p_volume_oz: volumeOz });
  if (error) throw error;
  track("entry_amount_edited");
  const r = data as { amount_oz: number; volume_oz: number };
  const pending = healthOz.get(id); // not mirrored yet: Health gets the corrected amount
  if (pending && Number(r.volume_oz) > 0) pending.oz = Number(r.volume_oz);
  return { amount_oz: Number(r.amount_oz), volume_oz: Number(r.volume_oz) };
}
export async function saveSettings(patch: Partial<Settings>) {
  const uid = await getUserId();
  const row: Record<string, unknown> = { id: uid, updated_at: new Date().toISOString() };
  if (patch.daily_goal_oz != null) row.daily_goal_oz = Math.round(Math.min(MAX_BASE_GOAL_OZ, Math.max(16, patch.daily_goal_oz)));
  if (patch.bottle_size_oz != null) row.bottle_size_oz = Math.round(Math.min(128, Math.max(4, patch.bottle_size_oz)));
  if (patch.wake_time) row.wake_time = patch.wake_time;
  if (patch.sleep_time) row.sleep_time = patch.sleep_time;
  if (patch.favorite_drinks) row.favorite_drinks = patch.favorite_drinks.slice(0, 12);
  if (typeof patch.takes_creatine === "boolean") row.takes_creatine = patch.takes_creatine;
  if (patch.quick_amounts) row.quick_amounts = [...new Set(patch.quick_amounts.map((v) => Math.round(v * 10) / 10).filter((v) => v >= 1 && v <= 128))].sort((a, b) => a - b).slice(0, 16);
  const { error } = await sb.from("tracker_settings").upsert(row);
  if (error) throw error;
}

export async function saveProfile(patch: Partial<Pick<Profile, "display_name" | "username" | "bio" | "friends_can_view_summary" | "height_inches" | "weight_lbs" | "gender" | "birth_date">>) {
  const uid = await getUserId();
  const { error } = await sb.from("profiles").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", uid!);
  if (error) {
    if (error.code === "23505") throw new Error("That username is taken.");
    if (error.code === "23514") throw new Error("Usernames need 3-24 lowercase letters, numbers, or underscores.");
    throw error;
  }
}

async function rpc(name: string, args: Record<string, unknown>): Promise<RpcResult> {
  const { data, error } = await sb.rpc(name, args);
  if (error) return { ok: false, error: errorText(error) };
  if (typeof data === "boolean") return { ok: data, error: data ? undefined : "Nothing changed." };
  return data as RpcResult;
}
export const sendFriendRequest = (username: string) => rpc("send_friend_request", { p_username: username });
export const sendFriendRequestTo = (userId: string) => rpc("send_friend_request_to", { p_user: userId }).then((r) => { track("friend_request_sent"); return crewChanged(r); });
export type PersonResult = { id: string; username: string | null; display_name: string; avatar_url: string | null; relation: "friend" | "sent" | "received" | "none"; mutual: number; group_name: string | null };
/** Fuzzy people search on name/username; an empty query returns "people you may know". */
export async function searchPeople(q: string): Promise<PersonResult[]> {
  const { data, error } = await sb.rpc("search_people", { p_q: q });
  if (error) throw error;
  return (data ?? []) as PersonResult[];
}
const crewChanged = <T,>(r: T) => { if (typeof window !== "undefined") window.dispatchEvent(new Event("tally:groups-read")); return r; };
export const respondFriendRequest = (id: string, accept: boolean) => rpc("respond_friend_request", { p_request_id: id, p_accept: accept }).then((r) => { if (accept) track("friend_request_accepted"); return crewChanged(r); });
export const removeFriendship = (id: string) => rpc("remove_friendship", { p_request_id: id });
export const createGroup = (name: string, description?: string) => rpc("create_social_group", { p_name: name, p_description: description ?? null }).then((r) => { track("group_created"); return r; });
export const joinGroup = (code: string) => rpc("join_social_group", { p_code: code }).then((r) => { track("group_joined", { via: "code" }); return r; });
export const leaveGroup = (id: string) => rpc("leave_social_group", { p_group_id: id });

// ---------------------------------------------------------------- achievements
// Points scale with difficulty: quick wins are worth a little, long grinds a lot. They feed levels (lib/levels.ts).
export type Achievement = {
  key: string;
  title: string;
  detail: string;
  icon: MojiName;
  value: number;
  target: number;
  unlocked: boolean;
  points: number;
};

export function buildAchievements(o: Overview): Achievement[] {
  const a = (key: string, title: string, detail: string, icon: Achievement["icon"], value: number, target: number, points: number): Achievement => ({
    key, title, detail, icon, value: Math.min(value, target), target, unlocked: value >= target, points,
  });
  const life = Math.round(o.lifetime_oz);
  return [
    a("first-log", "First Sip", "Log your first drink", "drop", o.total_logs, 1, 10),
    a("first-tap", "Tap In", "Log with your Fathom bottle", "tap", o.nfc_logs, 1, 10),
    a("first-goal", "Goal Getter", "Hit your daily goal", "star", o.goal_days, 1, 15),
    a("streak-3", "On a Roll", "3-day goal streak", "flame", o.best_streak, 3, 25),
    // 0105: was a volume feat (125% of goal). Same key, now goal-based, so nothing rewards drinking past the goal.
    a("above", "High Five", "Hit your goal on 5 days", "trophy", o.goal_days, 5, 40),
    a("goal-10", "Consistent", "Hit your goal on 10 days", "target", o.goal_days, 10, 50),
    a("oz-1000", "1,000 oz Club", "Drink 1,000 oz lifetime", "bottle", life, 1000, 50),
    a("logs-100", "Centurion", "Log 100 drinks", "hundred", o.total_logs, 100, 60),
    a("streak-7", "Locked In", "7-day goal streak", "calendar", o.best_streak, 7, 75),
    a("taps-50", "Tap Habit", "Tap your tag 50 times", "bolt", o.nfc_logs, 50, 75),
    a("active-30", "Habit Formed", "Log on 30 different days", "sparkle", o.active_days, 30, 100),
    a("streak-14", "Two Weeks Strong", "14-day goal streak", "up", o.best_streak, 14, 150),
    a("goal-50", "Half Century", "Hit your goal on 50 days", "party", o.goal_days, 50, 150),
    a("oz-10000", "Ocean", "Drink 10,000 oz lifetime", "wave", life, 10000, 200),
    a("logs-500", "Regular", "Log 500 drinks", "hundred", o.total_logs, 500, 200),
    a("taps-250", "Tap Master", "Tap your tag 250 times", "rocket", o.nfc_logs, 250, 250),
    a("streak-30", "Unbreakable", "30-day goal streak", "crown", o.best_streak, 30, 300),
    a("goal-100", "Triple Digits", "Hit your goal on 100 days", "trophy", o.goal_days, 100, 300),
    a("active-100", "Lifer", "Log on 100 different days", "sunrise", o.active_days, 100, 300),
    a("oz-25000", "Reservoir", "Drink 25,000 oz lifetime", "wave", life, 25000, 400),
    a("logs-1000", "Devoted", "Log 1,000 drinks", "star", o.total_logs, 1000, 400),
    a("oz-50000", "Great Lake", "Drink 50,000 oz lifetime", "wave", life, 50000, 750),
    a("streak-100", "Centennial", "100-day goal streak", "shield", o.best_streak, 100, 800),
    a("active-365", "Every Season", "Log on 365 different days", "calendar", o.active_days, 365, 900),
    a("goal-365", "Year of Water", "Hit your goal on 365 days", "sun", o.goal_days, 365, 1000),
    a("oz-100000", "Hydro Titan", "Drink 100,000 oz lifetime", "crown", life, 100000, 1500),
    a("streak-365", "Legend", "365-day goal streak", "crown", o.best_streak, 365, 2000),
  ];
}

// ---------------------------------------------------------------- smart goal
export async function addAdjustment(kind: Adjustment["kind"], value: number, detail: Record<string, unknown> = {}) {
  const { data, error } = await sb.rpc("add_goal_adjustment", { p_kind: kind, p_value: value, p_detail: detail });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string; oz?: number };
  if (!r.ok) throw new Error(r.error || "Couldn't save that.");
  return r.oz ?? 0;
}
export async function removeAdjustment(id: string) {
  const { error } = await sb.rpc("dismiss_adjustment", { p_id: id });
  if (error) throw error;
}
/** Recompute today's automatic adjustments (synced workouts, recovery, catch-up). */
export async function refreshMyGoal() {
  await sb.rpc("refresh_my_goal");
}

// ---------------------------------------------------------------- connected health
export type HealthProvider = "whoop" | "apple" | "fitbit" | "garmin";
export type HealthConnection = { provider: HealthProvider; last_sync_at: string | null; last_error: string | null; connected_at: string; has_token: boolean };
export async function fetchHealthConnections(): Promise<HealthConnection[]> {
  const { data, error } = await sb.rpc("get_health_connections");
  if (error) throw error;
  return (data ?? []) as HealthConnection[];
}
/** The signed-in user's synced nights (row-level security limits this to their own). `local_day` is the morning the night ended. */
export async function fetchHealthDays(days: number): Promise<(HealthDay & { provider: string })[]> {
  const from = new Date(Date.parse(todayYMD() + "T12:00:00Z") - days * 864e5).toISOString().slice(0, 10);
  const { data, error } = await sb.from("health_daily").select("provider, local_day, sleep_hours, recovery_score, resting_hr").gte("local_day", from).order("local_day");
  if (error) throw error;
  return (data ?? []) as (HealthDay & { provider: string })[];
}
async function healthFn(body: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke("health-sync", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? (await ctx.json().catch(() => null))?.error : null;
    throw new Error(msg || "Couldn't reach the sync service.");
  }
  return data as Record<string, unknown>;
}
export async function connectWhoop() {
  track("health_connect_started", { provider: "whoop" });
  const { isNative } = await import("@/lib/native");
  const r = await healthFn({ action: "start", provider: "whoop", native: isNative(), bind: true });
  if (isNative()) {
    // In the iOS app, sign in to WHOOP in the in-app browser, then refresh when it's closed.
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: String(r.url), presentationStyle: "popover" });
    return;
  }
  window.location.href = String(r.url);
}
/** Second half of a bound WHOOP connect (0087): the server checks this session started it. */
export const finishWhoop = (code: string, state: string) => healthFn({ action: "finish", code, state });
export const syncHealthNow = () => healthFn({ action: "sync" });
export const disconnectHealth = (provider: HealthProvider) => healthFn({ action: "disconnect", provider });
export async function createAppleToken(): Promise<string> {
  track("health_connect_started", { provider: "apple" });
  const { data, error } = await sb.rpc("create_apple_ingest_token");
  if (error) throw error;
  return data as string;
}

export function discardPending(id: string) {
  writeOutbox(readOutbox().filter((x) => x.id !== id));
}

// Last good Today data, so the app still opens (read-only) when offline.
const SNAP = "tally_today_snapshot";
export function saveSnapshot(uid: string, data: unknown) {
  try { localStorage.setItem(SNAP, JSON.stringify({ uid, at: Date.now(), data })); } catch { /* quota */ }
}
export function readSnapshot<T>(uid: string): { at: number; data: T } | null {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP) || "null");
    return s && s.uid === uid ? s : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- coach chat
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; created_at: string };
export async function fetchChat(): Promise<ChatMessage[]> {
  const { data, error } = await sb.from("coach_messages").select("id, role, content, created_at").order("created_at", { ascending: false }).limit(40);
  if (error) throw error;
  // Oldest first. Older rows can share a timestamp, so a question always goes before its answer.
  return ((data ?? []) as ChatMessage[])
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.created_at.localeCompare(b.m.created_at)
      || (a.m.role === b.m.role ? b.i - a.i : a.m.role === "user" ? -1 : 1))
    .map(({ m }) => ({ ...m, content: m.role === "assistant" ? tidyCoachText(m.content) : m.content }));
}

/** Plain, friendly text: no markdown symbols or code-style names (also cleans older saved replies). */
export function tidyCoachText(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[*•]\s+/gm, "- ")
    .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (w) => w.replace(/_/g, " "))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export async function askCoach(message: string, fill?: "today" | "yesterday", retried = false): Promise<{ reply: string; ai: boolean; changed?: boolean; busy?: boolean }> {
  if (!retried) track("coach_message_sent");
  const { data, error } = await sb.functions.invoke("coach-chat", { body: { message, fill } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? (await ctx.json().catch(() => null))?.error : null;
    throw new Error(msg || "The coach is unavailable right now.");
  }
  const res = data as { reply: string; ai: boolean; changed?: boolean; busy?: boolean };
  // The AI provider was briefly rate-limited: wait a moment and try once more before showing "busy".
  if (res.busy && !retried) {
    await new Promise((ok) => setTimeout(ok, 5000));
    return askCoach(message, fill, true);
  }
  if (res.changed) track("coach_log_edited");
  return res;
}
export async function clearChat() {
  const uid = await getUserId();
  const { error } = await sb.from("coach_messages").delete().eq("user_id", uid!);
  if (error) throw error;
  // Start fresh: also drop the coach's notes and remembered facts.
  await Promise.all([
    sb.from("coach_chat_summaries").delete().eq("user_id", uid!),
    sb.from("coach_memories").delete().eq("user_id", uid!),
  ]);
}

// ---------------------------------------------------------------- challenges & nudges
export type Challenge = {
  id: string; name: string; metric: "oz" | "goal_days" | "goal_pct"; starts_at: string; ends_at: string;
  is_creator: boolean; my_status: "invited" | "joined"; finished: boolean; creator_name: string;
  /** Sent but not accepted yet: it starts, for `days` days, when the first friend accepts. */
  pending?: boolean; days?: number | null;
  standings: { id: string; display_name: string; username: string | null; avatar_url: string | null; is_me: boolean; status: string; score: number | null }[];
};
export async function fetchChallenges(): Promise<Challenge[]> {
  const { data, error } = await sb.rpc("get_challenges");
  if (error) throw error;
  return (data ?? []) as Challenge[];
}
export const createChallenge = (name: string, metric: Challenge["metric"], days: number, friendIds: string[]) =>
  rpc("create_challenge", { p_name: name, p_metric: metric, p_days: days, p_friend_ids: friendIds });
export const respondChallenge = (id: string, accept: boolean) => rpc("respond_challenge", { p_challenge_id: id, p_accept: accept }).then(crewChanged);
export const leaveChallenge = (id: string) => rpc("leave_challenge", { p_challenge_id: id });

export async function nudgeFriend(friendId: string) {
  const r = await rpc("nudge_friend", { p_friend: friendId });
  if (!r.ok) return r;
  await sb.functions.invoke("coach-push", { body: { action: "nudge", id: r.id } }).catch(() => {});
  return r;
}

/** One-tap kudos for a friend who hit today's goal (0044). Once per friend per their local day. */
export async function cheerFriend(friendId: string) {
  const r = await rpc("cheer_friend", { p_friend: friendId });
  if (!r.ok) return r;
  await sb.functions.invoke("coach-push", { body: { action: "cheer", id: r.id } }).catch(() => {});
  return r;
}
/** Friends you've already cheered today, so the button shows Cheered after a reload. */
export async function fetchMyCheersToday(): Promise<Set<string>> {
  const { data, error } = await sb.rpc("get_my_cheers_today");
  if (error) return new Set();
  return new Set((data ?? []) as string[]);
}
/** Cheers received since this device last looked, for the Home toast. Marks them seen. */
export async function takeNewCheers(userId: string): Promise<{ name: string; senderId: string | null }[]> {
  const key = `fathom.cheers.seen.${userId}`;
  let since = "";
  try { since = localStorage.getItem(key) ?? ""; } catch {}
  // The marker is the newest cheer's server sent_at, never the device clock, so clock skew can't hide or repeat cheers (0136).
  const cheers = () => sb.from("coach_notifications").select("title, sent_at, sender_id").eq("user_id", userId).eq("kind", "cheer");
  if (!since) {
    // First run on this device: older cheers count as seen.
    const { data, error } = await cheers().order("sent_at", { ascending: false }).limit(1);
    if (error) return [];
    try { localStorage.setItem(key, data?.[0]?.sent_at ?? "1970-01-01T00:00:00Z"); } catch {}
    return [];
  }
  const { data, error } = await cheers().gt("sent_at", since).order("sent_at", { ascending: false }).limit(20);
  if (error) return [];
  if (data?.length) { try { localStorage.setItem(key, data[0].sent_at); } catch {} }
  return (data ?? []).map((n) => ({ name: String(n.title).replace(/ cheered your goal$/, ""), senderId: (n.sender_id as string | null) ?? null }));
}

// ---------------------------------------------------------------- Sleep-aware schedule
export type Schedule = { source: string | null; tailored: boolean; woke_today?: boolean; wake_minute: number; bed_minute: number; usual_wake_minute?: number | null; nights?: number };
export const DEFAULT_SCHEDULE: Schedule = { source: null, tailored: false, wake_minute: 420, bed_minute: 1380 };
/** Wearable-derived wake/bed times, or the fixed 7 AM – 11 PM schedule without one. */
export async function fetchSchedule(): Promise<Schedule> {
  const { data, error } = await sb.rpc("get_my_schedule");
  if (error || !data) return DEFAULT_SCHEDULE;
  return data as Schedule;
}
export const minToHHMM = (m: number) => { const n = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; };
export const providerName = (p: string | null | undefined) => (p === "whoop" ? "WHOOP" : p === "apple" ? "Apple Health" : p ?? "");

// ---------------------------------------------------------------- Safety caps (mirrored in the database)
/** Healthy kidneys clear only ~0.8-1.0 L/hour, so Fathom never recommends extreme amounts. */
export const MAX_BASE_GOAL_OZ = 160;
export const MAX_ADJUST_OZ = 48;
export const MAX_DAILY_GOAL_OZ = 192;
export const MAX_ALCOHOL_DRINKS = 4;

/** Default base goal from drinks only (National Academies AI minus ~20% from food). */
// Base goal from drinks: 100 oz (men) / 75 oz (women) / 90 oz (unspecified) for a reference body
// (5'10" 175 lb / 5'4" 145 lb / 5'7" 160 lb), scaled by body surface area (sqrt of height x weight),
// clamped to -20%/+25% and rounded to 5 oz. Mirrors public.default_goal_oz in SQL.
export function defaultGoalOz(gender: string | null | undefined, heightIn?: number | null, weightLbs?: number | null, birthDate?: string | null) {
  // By age (mirrors default_goal_oz on the server): the National Academies set lower amounts for teens and the same amount for
  // everyone 19 and up. They deliberately don't lower it for older adults, because thirst gets less reliable with age.
  const age = ageFrom(birthDate) ?? 99;
  const [base, refH, refW] = age < 14 ? [gender === "male" ? 61 : gender === "female" ? 54 : 58, 61, 100]
    : age < 19 ? (gender === "male" ? [88, 68, 134] : gender === "female" ? [61, 64, 119] : [75, 66, 127])
    : gender === "male" ? [100, 70, 175] : gender === "female" ? [75, 64, 145] : [90, 67, 160];
  const h = heightIn && heightIn >= 36 && heightIn <= 107 ? heightIn : refH;
  const w = weightLbs && weightLbs >= 60 && weightLbs <= 700 ? weightLbs : refW;
  const ratio = Math.min(1.25, Math.max(0.8, Math.sqrt((h * w) / (refH * refW))));
  return Math.round((base * ratio) / 5) * 5;
}

/** Daily average for a range (0147). Today is still in progress, so it counts only once it beats the completed-day
 *  average; until then the morning doesn't drag the number down. With no completed days yet it's today's total. */
export function dailyAverageOz(days: { date: string; oz: number }[], today: string): number {
  const done = days.filter((d) => d.date !== today);
  const t = days.find((d) => d.date === today)?.oz ?? 0;
  if (!done.length) return t;
  const base = done.reduce((a, d) => a + d.oz, 0) / done.length;
  return t > base ? (base * done.length + t) / (done.length + 1) : base;
}
