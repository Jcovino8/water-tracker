import { browserSupabase as sb } from "@/lib/supabase-browser";
import type { MojiName } from "@/components/tallymoji";
import { fmtOz } from "@/lib/tally";

export type HabitProfile = {
  status: "learning" | "ready";
  window_days: number;
  active_days: number;
  goal_oz: number;
  wake_time: string;
  sleep_time: string;
  avg_daily_oz: number;
  avg_active_day_oz: number;
  goal_hit_rate: number;
  logged_day_rate: number;
  consistency: number;
  first_sip_minute: number | null;
  last_sip_minute: number | null;
  median_gap_minutes: number | null;
  avg_drink_oz: number;
  drinks_per_active_day: number;
  morning_share: number;
  evening_share: number;
  nfc_share: number;
  peak_hour: number | null;
  slump_start_hour: number | null;
  hourly_avg_oz: number[];
  weekday_avg_oz: number[];
  best_weekday: number | null;
  worst_weekday: number | null;
  last7_avg_oz: number | null;
  prior21_avg_oz: number | null;
  computed_at: string;
};

export type Insight = { key: string; moji: MojiName; title: string; body: string };

export async function fetchHabitProfile(): Promise<HabitProfile> {
  const { data, error } = await sb.rpc("get_habit_profile");
  if (error) throw error;
  return data as HabitProfile;
}

const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
export const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24, m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h >= 12 ? "PM" : "AM"}`;
};
const hourLabel = (h: number) => clock(h * 60);
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Turns the learned profile into plain-English observations, most useful first. */
/** `trackedDays` = days since the first log, when known. The logging-rate insight only counts those days (0030a). */
export function buildInsights(p: HabitProfile, opts: { trackedDays?: number } = {}): Insight[] {
  if (p.status === "learning") {
    return [{ key: "learning", moji: "sparkle", title: "Learning your rhythm", body: `Log on ${Math.max(1, 3 - p.active_days)} more ${3 - p.active_days === 1 ? "day" : "days"} and your coach will start spotting patterns.` }];
  }
  const out: (Insight & { score: number })[] = [];

  if (p.first_sip_minute != null) {
    const lag = p.first_sip_minute - toMin(p.wake_time);
    out.push(lag > 90
      ? { key: "first", moji: "sunrise", score: 9, title: `Your first sip is around ${clock(p.first_sip_minute)}`, body: `That's ${Math.round(lag / 60 * 10) / 10} hours after you wake. A glass right when you get up makes the whole day easier.` }
      : { key: "first", moji: "sunrise", score: 3, title: `You start early, around ${clock(p.first_sip_minute)}`, body: "Drinking soon after waking is one of your strongest habits." });
  }
  if (p.slump_start_hour != null) {
    const s = p.slump_start_hour;
    const oz = (p.hourly_avg_oz[s] ?? 0) + (p.hourly_avg_oz[s + 1] ?? 0) + (p.hourly_avg_oz[s + 2] ?? 0);
    out.push({ key: "slump", moji: "hourglass", score: 8, title: `${hourLabel(s)}–${hourLabel(s + 3)} is your dry spell`, body: oz < 4 ? "You barely drink in this window. Keep your bottle in sight then." : `You average just ${fmtOz(oz)} oz in those three hours.` });
  }
  if (p.worst_weekday != null && p.best_weekday != null && p.weekday_avg_oz[p.best_weekday] - p.weekday_avg_oz[p.worst_weekday] > 15) {
    out.push({ key: "weekday", moji: "calendar", score: 7, title: `${DAYS[p.worst_weekday]} are your weak spot`, body: `${fmtOz(p.weekday_avg_oz[p.worst_weekday])} oz on average vs ${fmtOz(p.weekday_avg_oz[p.best_weekday])} oz on ${DAYS[p.best_weekday]}.` });
  }
  if (p.last7_avg_oz != null && p.prior21_avg_oz) {
    const change = (p.last7_avg_oz - p.prior21_avg_oz) / p.prior21_avg_oz;
    if (Math.abs(change) >= 0.1) out.push(change > 0
      ? { key: "trend", moji: "up", score: 6, title: `Up ${Math.round(change * 100)}% this week`, body: `${fmtOz(p.last7_avg_oz)} oz a day lately, up from ${fmtOz(p.prior21_avg_oz)}. Keep it rolling.` }
      : { key: "trend", moji: "down", score: 8, title: `Down ${Math.round(-change * 100)}% this week`, body: `${fmtOz(p.last7_avg_oz)} oz a day lately, down from ${fmtOz(p.prior21_avg_oz)}.` });
  }
  if (p.evening_share > 0.35) {
    out.push({ key: "evening", moji: "moon", score: 6, title: `${Math.round(p.evening_share * 100)}% of your water comes after 7 PM`, body: "Late catch-up drinking can interrupt sleep. Try shifting some of it to the morning." });
  } else if (p.morning_share > 0.45) {
    out.push({ key: "morning", moji: "rocket", score: 3, title: "You front-load your day", body: `${Math.round(p.morning_share * 100)}% of your water comes before noon. That's exactly the right shape.` });
  }
  if (p.median_gap_minutes != null && p.median_gap_minutes > 150) {
    out.push({ key: "gap", moji: "bottle", score: 5, title: `About ${Math.round(p.median_gap_minutes / 60 * 10) / 10} hours between drinks`, body: `Smaller, more frequent sips absorb better than ${fmtOz(p.avg_drink_oz)} oz at once.` });
  }
  if (p.goal_hit_rate >= 0.6) out.push({ key: "goal", moji: "trophy", score: 4, title: `You hit your goal ${Math.round(p.goal_hit_rate * p.window_days)} of the last ${p.window_days} days`, body: "Strong consistency. Consider nudging your goal up." });
  else if (p.avg_daily_oz > 0) out.push({ key: "goal", moji: "target", score: 5, title: `Averaging ${fmtOz(p.avg_daily_oz)} of ${fmtOz(p.goal_oz)} oz`, body: (() => { const n = Math.max(1, Math.round((p.goal_oz - p.avg_daily_oz) / 8)); return `About ${n} more ${n === 1 ? "glass" : "glasses"} a day would close the gap.`; })() });
  // Count from the first log so a new account isn't told it missed days before it existed; skip it in the first week.
  const span = Math.min(p.window_days, opts.trackedDays ?? p.window_days);
  const loggedDays = Math.min(span, Math.round(p.logged_day_rate * p.window_days));
  if (span >= 7 && loggedDays / span < 0.75) out.push({ key: "logging", moji: "drop", score: 7, title: `You logged on ${loggedDays} of ${span} days`, body: "Missed days hide your real pattern. Bottle taps make logging automatic." });

  return out.sort((a, b) => b.score - a.score).map((i) => ({ key: i.key, moji: i.moji, title: i.title, body: i.body }));
}
