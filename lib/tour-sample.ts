import type { HabitProfile } from "@/lib/habits";
import type { Overview } from "@/lib/tally";

/** Made-up week the app tour shows on Trends on an account's first day, so there's something to point at. Never saved. */
export function sampleOverview(real: Overview): Overview {
  const goal = real.today_goal_oz || real.goal_oz || 100;
  // Monday to Sunday, ending on the latest Sunday, so the chart is always a full week.
  const now = new Date(`${real.today}T12:00:00Z`), sunday = now.getTime() - now.getUTCDay() * 864e5;
  const day = (back: number) => new Date(sunday - back * 864e5).toISOString().slice(0, 10);
  const share = [0.82, 1.04, 0.91, 1.08, 0.74, 1.03, 1.01];
  const daily = share.map((s, i) => ({ date: day(share.length - 1 - i), oz: Math.round(goal * s), logs: 6, goal }));
  return { ...real, today: day(0), goal_oz: goal, first_day: day(27), daily, current_streak: 2, best_streak: 9, goal_days: 4, active_days: 7 };
}

export function sampleHabits(real: Overview): HabitProfile {
  const goal = real.today_goal_oz || real.goal_oz || 100;
  const byHour = [0, 0, 0, 0, 0, 0, 2, 9, 11, 10, 9, 10, 14, 11, 8, 3, 2, 3, 8, 9, 7, 4, 1, 0];
  return {
    status: "ready", window_days: 30, active_days: 28, goal_oz: goal, wake_time: "07:00", sleep_time: "23:00",
    avg_daily_oz: goal, avg_active_day_oz: goal, goal_hit_rate: 0.7, logged_day_rate: 0.95, consistency: 0.8,
    first_sip_minute: 450, last_sip_minute: 1260, median_gap_minutes: 120, avg_drink_oz: 16, drinks_per_active_day: 6,
    morning_share: 0.35, evening_share: 0.25, nfc_share: 0.5, peak_hour: 12, slump_start_hour: 15, hourly_avg_oz: byHour,
    weekday_avg_oz: Array(7).fill(goal), best_weekday: 3, worst_weekday: 0, last7_avg_oz: goal, prior21_avg_oz: goal, computed_at: "",
  };
}
