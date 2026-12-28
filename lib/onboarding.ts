export const ONBOARDING_SEEN_KEY = "tally_onboarding_seen";

export function hasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Answers from /get-started, kept on this device until the account is created. */
export type SignupProfile = { name: string; gender: string; heightFeet: string; heightInches: string; weightLbs: string; bottleSize: string };
const PROFILE_KEY = "fathom_signup_profile";

export function readSignupProfile(): SignupProfile | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(PROFILE_KEY) || "null") as SignupProfile | null;
    return p && p.heightFeet && p.weightLbs && p.bottleSize ? p : null;
  } catch {
    return null;
  }
}
export function saveSignupProfile(p: SignupProfile) {
  try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* storage disabled */ }
}
export function clearSignupProfile() {
  try { window.localStorage.removeItem(PROFILE_KEY); } catch { /* storage disabled */ }
}

/**
 * Apply saved /get-started answers to a brand-new account (email or Google/Apple), then forget them.
 * Only for accounts created in the last day so a stale answer set never overwrites an existing user.
 */
export async function applySignupProfile(userCreatedAt: string | undefined) {
  const p = readSignupProfile();
  if (!p) return;
  if (!userCreatedAt || Date.now() - new Date(userCreatedAt).getTime() > 86_400_000) { clearSignupProfile(); return; }
  const { saveProfile, saveSettings, defaultGoalOz } = await import("@/lib/tally");
  const h = Number(p.heightFeet) * 12 + Number(p.heightInches || 0);
  const w = Number(p.weightLbs);
  await saveProfile({ ...(p.name ? { display_name: p.name } : {}), gender: p.gender, height_inches: h, weight_lbs: w });
  await saveSettings({ bottle_size_oz: Number(p.bottleSize), daily_goal_oz: defaultGoalOz(p.gender, h, w) });
  clearSignupProfile();
}
