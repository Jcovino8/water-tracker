export const ONBOARDING_SEEN_KEY = "tally_onboarding_seen";

export function hasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Remember that this device has been through onboarding (or logged in), so later logged-out visits go to /login. */
export function markOnboardingSeen() {
  try { window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1"); } catch { /* storage disabled */ }
}

/** Answers from /get-started, kept on this device until the account is created. */
export type SignupProfile = { name: string; gender: string; birthDate: string; heightFeet: string; heightInches: string; weightLbs: string; bottleSize: string };
const PROFILE_KEY = "fathom_signup_profile";

export function readSignupProfile(): SignupProfile | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(PROFILE_KEY) || "null") as SignupProfile | null;
    return p && p.heightFeet && p.weightLbs && p.bottleSize ? p : null;
  } catch {
    return null;
  }
}
/** `submitted`: the person tapped Create account / Continue with Apple or Google with these answers. */
export function saveSignupProfile(p: SignupProfile, submitted = false) {
  const { name, gender, birthDate, heightFeet, heightInches, weightLbs, bottleSize } = p;
  const out = { name, gender, birthDate, heightFeet, heightInches, weightLbs, bottleSize, ...(submitted ? { submittedAt: Date.now() } : {}) };
  try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(out)); } catch { /* storage disabled */ }
}
export function clearSignupProfile() {
  try { window.localStorage.removeItem(PROFILE_KEY); } catch { /* storage disabled */ }
}

/**
 * Apply saved /get-started answers to a brand-new account (email or Google/Apple), then forget them.
 * Only for accounts created in the last day, after sign-up was submitted from this device, so a stale
 * answer set never overwrites an existing user.
 */
export async function applySignupProfile(userCreatedAt: string | undefined) {
  const p = readSignupProfile() as (SignupProfile & { submittedAt?: number }) | null;
  if (!p) return;
  const created = userCreatedAt ? new Date(userCreatedAt).getTime() : NaN;
  // Only answers this device actually signed up with, and only for an account made at or after that tap
  // (10 min slack for device clock skew). Otherwise logging in to an existing account after poking through
  // onboarding, or a second person on the same device, would overwrite that account's profile.
  if (!created || Date.now() - created > 86_400_000 || !p.submittedAt || created < p.submittedAt - 600_000) { clearSignupProfile(); return; }
  const { saveProfile, saveSettings, defaultGoalOz } = await import("@/lib/tally");
  const h = Number(p.heightFeet) * 12 + Number(p.heightInches || 0);
  const w = Number(p.weightLbs);
  // Each write stands alone, and the answers are cleared after one attempt, so one bad field can't block the
  // rest or retry on every load (0165).
  try {
    try { await saveProfile({ ...(p.name ? { display_name: p.name } : {}), gender: p.gender, height_inches: h, weight_lbs: w, ...(p.birthDate ? { birth_date: p.birthDate } : {}) }); }
    catch (e) { console.warn("applySignupProfile: profile not saved", e); }
    const bottle = Math.round(Number(p.bottleSize));
    await saveSettings({ ...(bottle >= 4 && bottle <= 128 ? { bottle_size_oz: bottle } : {}), daily_goal_oz: defaultGoalOz(p.gender, h, w, p.birthDate) });
  } finally { clearSignupProfile(); }
}
