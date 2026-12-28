import { browserSupabase as sb } from "@/lib/supabase-browser";

export const TZ = "America/New_York";

// ---------------------------------------------------------------- types
export type Settings = {
  daily_goal_oz: number;
  bottle_size_oz: number;
  wake_time: string; // HH:MM
  sleep_time: string; // HH:MM
  favorite_drinks: FavoriteDrink[];
};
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
  created_at: string;
};

export type Entry = {
  id: string;
  amount_oz: number;
  source: "nfc" | "manual";
  bottle_name: string | null;
  created_at: string;
  additions?: { id: string; addition_name: string }[];
};

export type DayTotal = { date: string; oz: number; logs: number };
export type Overview = {
  today: string;
  goal_oz: number;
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
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
}
export function fmtDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", opts);
}
export function todayLabel() {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
}
export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
}
/** Start of "today" in America/New_York as an ISO instant. */
export function startOfTodayISO() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(now)
    .reduce<Record<string, string>>((a, p) => ((a[p.type] = p.value), a), {});
  const elapsed = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000;
  return new Date(Math.floor((now.getTime() - elapsed) / 1000) * 1000).toISOString();
}
/** Current wall-clock time in New York as a Date whose local fields match. */
export function nowInTZ() {
  return new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));
}

export function errorText(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return "Something went wrong. Try again.";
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
    .select("daily_goal_oz, bottle_size_oz, wake_time, sleep_time, favorite_drinks")
    .eq("id", uid!)
    .maybeSingle();
  if (error) throw error;
  return {
    daily_goal_oz: Number(data?.daily_goal_oz ?? 128),
    bottle_size_oz: Number(data?.bottle_size_oz ?? 25),
    wake_time: hhmm(data?.wake_time, "07:00"),
    sleep_time: hhmm(data?.sleep_time, "23:00"),
    favorite_drinks: Array.isArray(data?.favorite_drinks) ? (data!.favorite_drinks as FavoriteDrink[]) : [],
  };
}

export async function fetchProfile(): Promise<Profile> {
  const uid = await getUserId();
  const { data, error } = await sb.from("profiles").select("*").eq("id", uid!).single();
  if (error) throw error;
  return data as Profile;
}

export async function fetchOverview(days = 30): Promise<Overview> {
  const { data, error } = await sb.rpc("get_hydration_overview", { p_days: days });
  if (error) throw error;
  return data as Overview;
}

export async function fetchTodayEntries(): Promise<Entry[]> {
  const { data, error } = await sb
    .from("water_entries")
    .select("id, amount_oz, source, bottle_name, created_at, additions:water_entry_additions(id, addition_name)")
    .gte("created_at", startOfTodayISO())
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
export async function logWater(amountOz: number, opts: { bottleName?: string; electrolytes?: boolean } = {}) {
  const uid = await getUserId();
  if (!uid) throw new Error("You're signed out.");
  const amount = Math.round(amountOz * 10) / 10;
  if (!(amount > 0 && amount <= 256)) throw new Error("Amount must be between 0.1 and 256 oz.");
  const { data, error } = await sb
    .from("water_entries")
    .insert({ user_id: uid, amount_oz: amount, source: "manual", bottle_name: opts.bottleName?.slice(0, 80) || "Water" })
    .select("id")
    .single();
  if (error) throw error;
  if (opts.electrolytes) {
    const { error: addErr } = await sb.from("water_entry_additions").insert({
      water_entry_id: data.id,
      user_id: uid,
      addition_name: "Electrolytes",
      addition_type: "electrolyte_mix",
      serving_count: 1,
    });
    if (addErr) throw addErr;
  }
  return data.id as string;
}

export async function deleteEntry(id: string) {
  const { error } = await sb.from("water_entries").delete().eq("id", id);
  if (error) throw error;
}

export async function saveSettings(patch: Partial<Settings>) {
  const uid = await getUserId();
  const row: Record<string, unknown> = { id: uid, updated_at: new Date().toISOString() };
  if (patch.daily_goal_oz != null) row.daily_goal_oz = Math.round(Math.min(512, Math.max(16, patch.daily_goal_oz)));
  if (patch.bottle_size_oz != null) row.bottle_size_oz = Math.round(Math.min(128, Math.max(4, patch.bottle_size_oz)));
  if (patch.wake_time) row.wake_time = patch.wake_time;
  if (patch.sleep_time) row.sleep_time = patch.sleep_time;
  if (patch.favorite_drinks) row.favorite_drinks = patch.favorite_drinks.slice(0, 12);
  const { error } = await sb.from("tracker_settings").upsert(row);
  if (error) throw error;
}

export async function saveProfile(patch: Partial<Pick<Profile, "display_name" | "username" | "bio" | "friends_can_view_summary" | "height_inches" | "weight_lbs" | "gender">>) {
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
  if (error) return { ok: false, error: error.message };
  if (typeof data === "boolean") return { ok: data, error: data ? undefined : "Nothing changed." };
  return data as RpcResult;
}
export const sendFriendRequest = (username: string) => rpc("send_friend_request", { p_username: username });
export const respondFriendRequest = (id: string, accept: boolean) => rpc("respond_friend_request", { p_request_id: id, p_accept: accept });
export const removeFriendship = (id: string) => rpc("remove_friendship", { p_request_id: id });
export const createGroup = (name: string, description?: string) => rpc("create_social_group", { p_name: name, p_description: description ?? null });
export const joinGroup = (code: string) => rpc("join_social_group", { p_code: code });
export const leaveGroup = (id: string) => rpc("leave_social_group", { p_group_id: id });

// ---------------------------------------------------------------- achievements
export type Achievement = {
  key: string;
  title: string;
  detail: string;
  icon: "drop" | "flame" | "trophy" | "wave" | "bolt" | "star" | "tag" | "calendar";
  value: number;
  target: number;
  unlocked: boolean;
};

export function buildAchievements(o: Overview): Achievement[] {
  const a = (key: string, title: string, detail: string, icon: Achievement["icon"], value: number, target: number): Achievement => ({
    key, title, detail, icon, value: Math.min(value, target), target, unlocked: value >= target,
  });
  const best = o.best_day?.oz ?? 0;
  return [
    a("first-log", "First Sip", "Log your first drink", "drop", o.total_logs, 1),
    a("first-goal", "Goal Getter", "Hit your daily goal", "star", o.goal_days, 1),
    a("first-tap", "Tap In", "Log with your Tally bottle", "tag", o.nfc_logs, 1),
    a("streak-3", "On a Roll", "3-day goal streak", "flame", o.best_streak, 3),
    a("streak-7", "Locked In", "7-day goal streak", "flame", o.best_streak, 7),
    a("streak-30", "Unbreakable", "30-day goal streak", "flame", o.best_streak, 30),
    a("goal-10", "Consistent", "Hit your goal on 10 days", "calendar", o.goal_days, 10),
    a("logs-100", "Centurion", "Log 100 drinks", "bolt", o.total_logs, 100),
    a("oz-1000", "1,000 oz Club", "Drink 1,000 oz lifetime", "wave", Math.round(o.lifetime_oz), 1000),
    a("oz-10000", "Ocean", "Drink 10,000 oz lifetime", "wave", Math.round(o.lifetime_oz), 10000),
    a("above", "Above & Beyond", "Beat your goal by 25%", "trophy", Math.round(best), Math.round(o.goal_oz * 1.25)),
    a("active-30", "Habit Formed", "Log on 30 different days", "calendar", o.active_days, 30),
  ];
}
