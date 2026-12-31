import { browserSupabase as sb } from "@/lib/supabase-browser";
import { buildAchievements, type Achievement, type Overview } from "@/lib/tally";
import { computeLevel, type LevelInfo } from "@/lib/levels";
import { putView, readView } from "@/lib/view-cache";

export type FriendProfile = {
  id: string; name: string; username: string | null; avatar_url: string | null; shares: boolean; is_friend: boolean;
  stats: (Pick<Overview, "today_oz" | "today_goal_oz" | "current_streak" | "best_streak" | "goal_days" | "active_days" | "lifetime_oz" | "total_logs" | "nfc_logs" | "first_day"> & { tap_oz: number; daily: { date: string; oz: number; goal: number }[] }) | null;
};

const key = (id: string) => `friend:${id}`;
/** The last loaded profile, so a friend you just opened paints instantly while it refreshes. */
export const cachedFriendProfile = (id: string) => readView<FriendProfile>(key(id)) ?? null;

export async function fetchFriendProfile(id: string): Promise<FriendProfile> {
  const { data, error } = await sb.rpc("get_friend_profile", { p_user: id });
  if (error) throw error;
  putView(key(id), data);
  return data as FriendProfile;
}

/** Achievements and level from a friend's shared stats. Null when they keep their totals private. */
export function friendLevel(f: FriendProfile | null): { achievements: Achievement[]; level: LevelInfo } | null {
  const s = f?.stats;
  if (!s) return null;
  const achievements = buildAchievements({ ...s, daily: [], best_day: null } as unknown as Overview);
  return { achievements, level: computeLevel(achievements, s.tap_oz ?? 0) };
}
