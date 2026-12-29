import type { Achievement } from "@/lib/tally";

// Levels: points come from achievements (harder = more) plus ounces logged by tapping a Fathom tag.
// Manual entries never earn points. Unlike Garmin (where most people stall at level 3–4 for good),
// the curve is gentle and open-ended: a new user hits level 2 on day one, about 4 after a solid first
// week, around 10 after a consistent month, and there's always another level to chase.

/** 5 points for every full 100 oz tapped. Smaller than any achievement (min 10). */
export const TAP_POINTS_PER_100_OZ = 5;
export const tapPoints = (tapOz: number) => Math.floor(Math.max(0, tapOz) / 100) * TAP_POINTS_PER_100_OZ;

/** Total points needed to reach a level (level 1 = 0). */
export function pointsForLevel(level: number) {
  if (level <= 1) return 0;
  return Math.round((5 * Math.pow(level - 1, 1.6)) ) * 5;
}

const TITLES: [number, string][] = [
  [1, "Droplet"], [3, "Splash"], [5, "Stream"], [8, "River"], [12, "Lake"], [17, "Ocean"], [24, "Tsunami"], [32, "Hydro Legend"],
];
export function levelTitle(level: number) {
  let t = TITLES[0][1];
  for (const [min, name] of TITLES) if (level >= min) t = name;
  return t;
}

export type LevelInfo = {
  level: number;
  title: string;
  points: number;
  achievementPoints: number;
  tapPoints: number;
  floor: number; // points at the start of this level
  next: number; // points needed for the next level
  progress: number; // 0..1 within the current level
};

export function computeLevel(achievements: Achievement[], tapOz: number): LevelInfo {
  const achievementPoints = achievements.filter((a) => a.unlocked).reduce((s, a) => s + a.points, 0);
  const tp = tapPoints(tapOz);
  const points = achievementPoints + tp;
  let level = 1;
  while (pointsForLevel(level + 1) <= points) level++;
  const floor = pointsForLevel(level), next = pointsForLevel(level + 1);
  return { level, title: levelTitle(level), points, achievementPoints, tapPoints: tp, floor, next, progress: (points - floor) / (next - floor) };
}

const SEEN_KEY = "tally_level_seen";
/** Returns the new level if the user leveled up since they last saw it (and records it). */
export function checkLevelUp(level: number, userId?: string): number | null {
  try {
    // Per account, so switching accounts on one device doesn't fire a false "Level up".
    const key = userId ? `${SEEN_KEY}:${userId}` : SEEN_KEY;
    const prev = Number(localStorage.getItem(key) || 0);
    localStorage.setItem(key, String(level));
    return prev > 0 && level > prev ? level : null;
  } catch { return null; }
}
