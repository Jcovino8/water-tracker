"use client";
import { SupplementsSheet } from "@/components/supplements";
import { supplementInfo } from "@/lib/supplements";
import { useCachedState } from "@/lib/view-cache";
import { AppHeader } from "@/components/inbox";
import { HealthPanel } from "@/components/health-panel";
import { LevelPanel } from "@/components/level-panel";
import { RemindersPanel } from "@/components/reminders-panel";
import { TagPanel } from "@/components/tag-panel";

import { resetAnalytics, track } from "@/lib/analytics";
import { useIsNative } from "@/lib/native";
import { forgetThisDevice } from "@/lib/coach";
import { startTour } from "@/components/app-tour";
import { BottlesSheet, useBottles } from "@/components/bottles";
import { primaryOf } from "@/lib/bottles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import {
  buildAchievements, defaultGoalOz, errorText, fetchOverview, fetchProfile, fetchTapOz, fetchSchedule, fetchSettings, fmtGal, Overview, Profile, providerName, saveProfile, saveSettings, Settings,
} from "@/lib/tally";
import { useSession } from "@/components/app-shell";
import { LevelCard, useLevelUp } from "@/components/level";
import { computeLevel } from "@/lib/levels";
import { ModerationPanel } from "@/components/moderation-panel";
import { LEGAL_STYLE, PrivacyContent, SupportContent, TermsContent } from "@/components/legal/legal-content";
import { LEGAL_UPDATED } from "@/lib/legal";
import { ageFrom, bdayISO, isoToBday, maskBday, MIN_AGE, UNDERAGE_COPY } from "@/lib/age";
import { AchievementShowcase } from "@/components/achievement-badge";
import { AvatarPicker } from "@/components/avatar-picker";
import { removeAvatar, uploadAvatar } from "@/lib/avatar";
import { BlockedSheet, ReportSheet } from "@/components/report-sheet";
import { AnalyticsToggle } from "@/components/analytics-toggle";
import { FasterLogSheet } from "@/components/faster-log";
import { PageLoader } from "@/components/fathom-logo";
import { Avatar, Button, Card, Field, Icon, Label, ListGroup, ListRow, Notice, SectionHeader, Segmented, Sheet, Toggle, toast } from "@/components/ui";
import { cmToInches, defaultBodyUnits, inchesToCm, kgToLbs, lbsToKg, saveBodyUnits, validCm, validKg, type BodyUnits } from "@/lib/body-units";

export default function ProfilePage() {
  const { email } = useSession();
  const [profile, setProfile] = useCachedState<Profile | null>("profile.profile", null);
  const native = useIsNative();
  const [fasterLog, setFasterLog] = useState(false);
  const [settings, setSettings] = useCachedState<Settings | null>("profile.settings", null);
  const [overview, setOverview] = useCachedState<Overview | null>("profile.overview", null);
  const [tapOz, setTapOz] = useCachedState<number | null>("profile.tapOz", null);
  const [isMod, setIsMod] = useCachedState("profile.mod", false);
  const [wearable, setWearable] = useCachedState<string | null>("profile.wearable", null);
  const [error, setError] = useState("");
  const bottles = useBottles();
  const primaryB = bottles ? primaryOf(bottles) : null;
  const [sheet, setSheetRaw] = useState<null | "goal" | "profile" | "bottle" | "report" | "delete" | "blocked" | "supplements" | "tag" | "reminders" | "health" | "level" | "moderation" | "support" | "privacy" | "terms">(null);
  // Bumped on every open so form sheets start from saved values instead of a previously cancelled edit.
  const [sheetKey, setSheetKey] = useState(0);
  // Lifetime stat follows the cm · kg choice (liters) and reads in oz until the first gallon, never "0.1 gal".
  const [lifeUnits, setLifeUnits] = useState<BodyUnits>(defaultBodyUnits);
  useEffect(() => { if (sheet) return; const t = setTimeout(() => setLifeUnits(defaultBodyUnits()), 0); return () => clearTimeout(t); }, [sheet]);
  const setSheet = (s: typeof sheet) => { if (s) setSheetKey((k) => k + 1); setSheetRaw(s); };

  const load = useCallback(async () => {
    try {
      const [p, s, o, t] = await Promise.all([fetchProfile(), fetchSettings(), fetchOverview(1), fetchTapOz().catch(() => 0)]);
      setTapOz(t);
      setProfile(p); setSettings(s); setOverview(o);
      fetchSchedule().then((sc) => setWearable(sc.source)).catch(() => {});
    } catch (e) { setError(errorText(e)); }
  }, [setOverview, setProfile, setSettings, setTapOz, setWearable]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    load();
    browserSupabase.rpc("am_i_moderator").then(({ data }) => setIsMod(data === true));
    window.addEventListener("tally:avatar", load);
    return () => window.removeEventListener("tally:avatar", load);
  }, [load, setIsMod]);

  // Deep link from Home's plan note: /profile?sheet=goal opens the goal & schedule sheet once data is in.
  const ready = !!(profile && settings && overview);
  useEffect(() => {
    if (!ready || new URLSearchParams(window.location.search).get("sheet") !== "goal") return;
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot deep link
    setSheetKey((k) => k + 1); setSheetRaw("goal");
  }, [ready]);

  const achievements = useMemo(() => (overview ? buildAchievements(overview) : null), [overview]);
  const level = useMemo(() => (achievements && tapOz !== null ? computeLevel(achievements, tapOz) : null), [achievements, tapOz]);
  useLevelUp(level);

  if (!profile || !settings || !overview) {
    return <div className="space-y-4 pt-16">{error ? <Notice>{error}</Notice> : <PageLoader className="min-h-[65dvh]" />}</div>;
  }

  const since = new Date(profile.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" });

  return (
    <div>
      <AppHeader title="Profile" />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}

      <section className="mt-4 flex items-center gap-4">
        <AvatarPicker name={profile.display_name} url={profile.avatar_url} size={76} onError={setError}
          onPick={async (blob) => {
            try { const url = await uploadAvatar(blob); setProfile({ ...profile, avatar_url: url }); toast("Photo updated"); }
            catch (e) { setError(errorText(e)); }
          }} />
        <div className="min-w-0">
          <p className="truncate text-[1.375rem] font-bold">{profile.display_name}</p>
          <p className="truncate text-[0.875rem] text-ink-2">{profile.username ? `@${profile.username} · since ${since}` : `Member since ${since}`}</p>
        </div>
      </section>
      {profile.bio && <p className="mt-4 text-[0.9375rem] text-ink-2">{profile.bio}</p>}
      <div data-tour="profile-level">
        {level && <LevelCard info={level} />}
        {achievements && <AchievementShowcase list={achievements} />}
      </div>

      <Card className="mt-5 grid grid-cols-3 divide-x divide-line py-4">
        {[
          lifetimeStat(overview.lifetime_oz, lifeUnits),
          { v: overview.best_streak, u: overview.best_streak === 1 ? "day" : "days", l: "Best streak" },
          { v: overview.goal_days, u: "", l: "Goal days" },
        ].map((s) => (
          <div key={s.l} className="text-center">
            <p className="num text-[28px] font-bold leading-none">{s.v}<span className="ml-1 text-[0.875rem] text-ink-3">{s.u}</span></p>
            <Label className="mt-1.5">{s.l}</Label>
          </div>
        ))}
      </Card>

      <SectionHeader title="Hydration" />
      <ListGroup>
        <div data-tour="profile-plan" className="divide-y divide-line">
        <ListRow icon="target" title="Goal & schedule" detail="Daily target and drinking plan" value={`${settings.daily_goal_oz} oz`} onClick={() => setSheet("goal")} />
        <ListRow icon="bottle" title="Bottles" detail={primaryB ? `Primary: ${primaryB.name}` : "Logged each time you tap your tag"} value={bottles ? `${bottles.length} saved` : ""} onClick={() => setSheet("bottle")} />
        {settings && <ListRow icon="pill" title="Supplements" detail={settings.supplements.length ? settings.supplements.map((k) => supplementInfo(k)?.label).filter(Boolean).join(", ") : "Creatine, greens, reds and more"} value={settings.supplements.length ? String(settings.supplements.length) : ""} onClick={() => setSheet("supplements")} />}
        </div>
        <div data-tour="profile-connect" className="divide-y divide-line">
        <ListRow icon="tag" title="Fathom tag" detail="Pair or manage your NFC tag" onClick={() => setSheet("tag")} />
        {native && <ListRow icon="bolt" title="Faster ways to log" detail="Widget, Siri and Back Tap" onClick={() => { track("faster_log", { from: "profile", action: "open" }); setFasterLog(true); }} />}
        <ListRow icon="bell" title="Reminders & quiet hours" detail="When Fathom nudges you" onClick={() => setSheet("reminders")} />
        <ListRow icon="heart-pulse" title="Health sync" detail="WHOOP and Apple Health" onClick={() => setSheet("health")} />
        </div>
        <ListRow icon="star" title="Level" detail={level ? `${level.points.toLocaleString()} pts · ${level.title}` : undefined} value={level ? `Lv ${level.level}` : ""} onClick={() => setSheet("level")} />
      </ListGroup>

      <SectionHeader title="Account" />
      <ListGroup>
        <ListRow icon="edit" title="Edit profile" detail="Name, birthday, bio, body" onClick={() => setSheet("profile")} />
        <div data-tour="profile-account" className="divide-y divide-line">
        <div className="flex items-center gap-3 px-4 py-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-surface-3"><Icon name="eye" size={18} /></span>
          <span className="min-w-0 flex-1"><span className="block text-[0.9375rem] font-medium">Share totals with friends</span><span className="block text-[0.8125rem] text-ink-3">Shown on leaderboards</span></span>
          <Toggle label="Share totals with friends" checked={profile.friends_can_view_summary} onChange={async (v) => {
            setProfile({ ...profile, friends_can_view_summary: v });
            try { await saveProfile({ friends_can_view_summary: v }); } catch (e) { setError(errorText(e)); setProfile(profile); }
          }} />
        </div>
        <AnalyticsToggle />
        <ListRow icon="mail" title="Email" value={<span className="block max-w-[180px] truncate">{email}</span>} />
        <ListRow icon="compass" title="Take the app tour" onClick={startTour} />
        </div>
        <ListRow icon="user-x" title="Blocked people" onClick={() => setSheet("blocked")} />
        <ListRow icon="flag" title="Report a problem" detail="Bugs, wrong numbers or ideas" onClick={() => setSheet("report")} />
        {isMod && <ListRow icon="lock" title="Moderation" detail="Review reports from the community" onClick={() => setSheet("moderation")} />}
      </ListGroup>

      <SectionHeader title="About" />
      <ListGroup>
        <ListRow icon="wave" title="Support" onClick={() => setSheet("support")} />
        <ListRow icon="shield" title="Privacy Policy" onClick={() => setSheet("privacy")} />
        <ListRow icon="doc" title="Terms of Use" onClick={() => setSheet("terms")} />
      </ListGroup>

      <div className="mt-6">
        <ListGroup>
          <ListRow icon="logout" title="Sign out" danger onClick={async () => { resetAnalytics(); await forgetThisDevice(); await browserSupabase.auth.signOut(); window.location.replace("/login"); }} />
          <ListRow icon="trash" title="Delete account" danger onClick={() => setSheet("delete")} />
        </ListGroup>
      </div>

      <GoalSheet key={`g${sheetKey}`} wearable={wearable} open={sheet === "goal"} onClose={() => setSheet(null)} settings={settings} gender={profile.gender} heightIn={profile.height_inches} weightLbs={profile.weight_lbs} birthDate={profile.birth_date}
        onSaved={(s) => { setSettings(s); toast("Goal updated"); }} />
      <Sheet open={sheet === "tag"} onClose={() => setSheet(null)} title="Fathom tag"><TagPanel /></Sheet>
      <Sheet open={sheet === "reminders"} onClose={() => setSheet(null)} title="Reminders"><RemindersPanel /></Sheet>
      <Sheet open={sheet === "health"} onClose={() => { setSheet(null); load(); }} title="Health sync"><HealthPanel /></Sheet>
      <Sheet open={sheet === "level"} onClose={() => setSheet(null)} title="Level"><LevelPanel /></Sheet>
      <Sheet open={sheet === "moderation"} onClose={() => setSheet(null)} title="Moderation"><ModerationPanel /></Sheet>
      <Sheet open={sheet === "support"} onClose={() => setSheet(null)} title="Support"><div className={`pb-4 ${LEGAL_STYLE}`}><SupportContent /></div></Sheet>
      <Sheet open={sheet === "privacy"} onClose={() => setSheet(null)} title="Privacy Policy"><div className={`pb-4 ${LEGAL_STYLE}`}><p className="text-[0.8125rem] text-ink-3">Last updated {LEGAL_UPDATED}</p><PrivacyContent /></div></Sheet>
      <Sheet open={sheet === "terms"} onClose={() => setSheet(null)} title="Terms of Use"><div className={`pb-4 ${LEGAL_STYLE}`}><p className="text-[0.8125rem] text-ink-3">Last updated {LEGAL_UPDATED}</p><TermsContent /></div></Sheet>
      <BlockedSheet open={sheet === "blocked"} onClose={() => setSheet(null)} />
      <FasterLogSheet open={fasterLog} onClose={() => setFasterLog(false)} />
      <ReportSheet open={sheet === "report"} onClose={() => setSheet(null)} kind="bug" />
      <DeleteAccountSheet open={sheet === "delete"} onClose={() => setSheet(null)} />
      <BottlesSheet open={sheet === "bottle"} onClose={() => setSheet(null)} bottles={bottles} />
      {settings && <SupplementsSheet open={sheet === "supplements"} onClose={() => setSheet(null)} value={settings.supplements} onSaved={(keys) => setSettings({ ...settings, supplements: keys, takes_creatine: keys.includes("creatine") })} />}
      <ProfileSheet key={`p${sheetKey}`} open={sheet === "profile"} onClose={() => setSheet(null)} profile={profile}
        onSaved={async (p, msg) => {
          setProfile(p);
          // Still on the recommended goal? Keep it matched to the new details. A goal you picked yourself is never changed.
          const rec = (x: Profile) => defaultGoalOz(x.gender, x.height_inches != null ? Number(x.height_inches) : null, x.weight_lbs != null ? Number(x.weight_lbs) : null, x.birth_date);
          const next = rec(p);
          if (Number(settings.daily_goal_oz) === rec(profile) && next !== rec(profile)) {
            try { await saveSettings({ daily_goal_oz: next }); setSettings({ ...settings, daily_goal_oz: next }); toast(`Saved. Your goal is now ${next} oz`); return; }
            catch (e) { setError(errorText(e)); }
          }
          toast(msg ?? "Profile saved");
        }} />
    </div>
  );
}

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const clock12 = (t: string) => { const n = toMin(t) % 1440, h = Math.floor(n / 60); return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
/** Awake hours between wake and bed; a bed time before 4 PM means after midnight. */
const dayHours = (wake: string, bed: string) => { const b = toMin(bed); return ((b < 960 ? b + 1440 : b) - toMin(wake)) / 60; };

function lifetimeStat(oz: number, units: BodyUnits) {
  if (units === "metric") {
    const l = oz * 0.0295735;
    return { v: l < 10 ? (Math.round(l * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 }) : Math.round(l).toLocaleString("en-US"), u: "L", l: "Lifetime" };
  }
  return oz < 128 ? { v: Math.round(oz).toLocaleString("en-US"), u: "oz", l: "Lifetime" } : { v: fmtGal(oz), u: "gal", l: "Lifetime" };
}

function GoalSheet({ open, onClose, settings, gender, heightIn, weightLbs, birthDate, onSaved, wearable }: { wearable: string | null; open: boolean; onClose: () => void; settings: Settings; gender: string | null; heightIn: number | null; weightLbs: number | null; birthDate: string | null; onSaved: (s: Settings) => void }) {
  const [goal, setGoal] = useState(String(settings.daily_goal_oz));
  const [wake, setWake] = useState(settings.wake_time || "07:00");
  const [bed, setBed] = useState(settings.sleep_time || "23:00");
  const hours = dayHours(wake, bed);
  // Bedtimes before 4 PM count as after midnight (same rule as get_my_schedule), so say that instead of "a 27-hour day".
  const windowErr = !wake || !bed || (hours >= 8 && hours <= 20) ? ""
    : hours > 20 && toMin(bed) < 960 && toMin(bed) > toMin(wake) ? "Bedtimes before 4 PM count as after midnight. Pick a bedtime in the evening or night."
    : `That's a ${Math.round(hours)}-hour day. Pick times ${hours < 8 ? "at least 8" : "no more than 20"} hours apart.`;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const recommended = defaultGoalOz(gender, heightIn != null ? Number(heightIn) : null, weightLbs != null ? Number(weightLbs) : null, birthDate);

  async function save() {
    const g = Number(goal);
    if (!goal.trim() || !Number.isFinite(g)) return setErr("Enter a daily goal in ounces.");
    if (g < 16) return setErr("Goal must be at least 16 oz.");
    if (g > 160) return setErr("Goal can be at most 160 oz. Much more than that isn't a safe daily target.");
    if (!wake || !bed) return setErr("Pick when you usually get up and go to bed.");
    if (windowErr) return setErr(windowErr);
    setBusy(true); setErr("");
    try {
      await saveSettings({ daily_goal_oz: g, wake_time: wake, sleep_time: bed });
      onSaved({ ...settings, daily_goal_oz: Math.round(g), wake_time: wake, sleep_time: bed });
      onClose();
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Goal & schedule">
      <div className="space-y-4">
        <Field label="Daily goal (oz)" type="number" inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value)}
          hint={<>Recommended: <button type="button" className="font-semibold text-hydro" onClick={() => setGoal(String(recommended))}>{recommended} oz</button> {gender === "male" || gender === "female" ? "from drinks, based on National Academies guidance and your age, height and weight" : "(100 for men, 75 for women)"}. Workouts, heat and alcohol add to it.</>} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Usually up at" type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
          <Field label="Usually in bed by" type="time" value={bed} onChange={(e) => setBed(e.target.value)} />
        </div>
        {windowErr && !err && <p className="-mt-2 text-[0.75rem] text-bad">{windowErr}</p>}
        <p className="text-[0.8125rem] text-ink-3">{wearable
          ? `${providerName(wearable)} sets these from your sleep. These times are used when it has no data.`
          : `Your plan runs from ${clock12(wake || "07:00")} to an hour before ${clock12(bed || "23:00")}, front-loaded earlier in the day.`}</p>
        <p className="text-[0.75rem] leading-snug text-ink-3">An estimate, not medical advice. If you have a heart or kidney condition, are pregnant, or have been told to limit fluids, check with your doctor.</p>
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={save}>Save</Button>
      </div>
    </Sheet>
  );
}

function ProfileSheet({ open, onClose, profile, onSaved }: { open: boolean; onClose: () => void; profile: Profile; onSaved: (p: Profile, msg?: string) => void }) {
  const [name, setName] = useState(profile.display_name);
  const [username, setUsername] = useState(profile.username ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [bday, setBday] = useState(isoToBday(profile.birth_date ?? ""));
  const birth = bdayISO(bday) ?? "";
  const [weight, setWeight] = useState(profile.weight_lbs ? String(profile.weight_lbs) : "");
  const [ft, setFt] = useState(profile.height_inches ? String(Math.floor(Number(profile.height_inches) / 12)) : "");
  const [inch, setInch] = useState(profile.height_inches ? String(Math.round(Number(profile.height_inches) % 12)) : "");
  // Metric entry (0161): stored values stay inches and lb.
  const [units, setUnits] = useState<BodyUnits>("imperial");
  const [cm, setCm] = useState(profile.height_inches ? String(inchesToCm(Number(profile.height_inches))) : "");
  const [kg, setKg] = useState(profile.weight_lbs ? String(lbsToKg(Number(profile.weight_lbs))) : "");
  useEffect(() => { const u = defaultBodyUnits(); const t = setTimeout(() => setUnits(u), 0); return () => clearTimeout(t); }, []);
  function switchUnits(u: BodyUnits) {
    if (u === units) return;
    if (u === "metric") {
      const h = ft ? Number(ft) * 12 + Number(inch || 0) : NaN;
      if (h >= 36 && h <= 107) setCm(String(inchesToCm(h)));
      if (Number(weight) >= 60 && Number(weight) <= 700) setKg(String(lbsToKg(Number(weight))));
    } else {
      if (validCm(cm)) { const h = cmToInches(Number(cm)); setFt(String(Math.floor(h / 12))); setInch(String(h % 12)); }
      if (validKg(kg)) setWeight(String(kgToLbs(Number(kg))));
    }
    setUnits(u); saveBodyUnits(u); setErr("");
  }
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const u = username.toLowerCase();
    if (!name.trim()) return setErr("Enter your name.");
    if (!/^[a-z0-9_]{3,24}$/.test(u)) return setErr("Usernames need 3-24 lowercase letters, numbers, or underscores.");
    if (bday.trim() || profile.birth_date) {
      const age = birth ? ageFrom(birth) : null;
      if (age === null) return setErr("Enter your birthday as MM / DD / YYYY.");
      if (age < MIN_AGE) return setErr(UNDERAGE_COPY);
    }
    let w: number | null, h: number | null;
    if (units === "metric") {
      if (cm.trim() && !validCm(cm)) return setErr("Enter a valid height.");
      if (kg.trim() && !validKg(kg)) return setErr("Enter a valid weight in kilograms.");
      h = cm.trim() ? cmToInches(Number(cm)) : null;
      w = kg.trim() ? kgToLbs(Number(kg)) : null;
      // Unchanged fields keep the exact stored value instead of a rounded round trip.
      if (h != null && profile.height_inches != null && inchesToCm(Number(profile.height_inches)) === Number(cm)) h = Number(profile.height_inches);
      if (w != null && profile.weight_lbs != null && lbsToKg(Number(profile.weight_lbs)) === Number(kg)) w = Number(profile.weight_lbs);
    } else {
      w = weight ? Number(weight) : null;
      if (w != null && !(w >= 60 && w <= 700)) return setErr("Enter a weight between 60 and 700 lb.");
      h = ft ? Number(ft) * 12 + Number(inch || 0) : null;
      if (h != null && !(h >= 36 && h <= 107)) return setErr("Enter a valid height.");
    }
    setBusy(true); setErr("");
    try {
      if (u !== profile.username) {
        const { data } = await browserSupabase.rpc("is_username_available", { candidate: u });
        if (data === false) { setBusy(false); return setErr("That username is taken."); }
      }
      const patch = { display_name: name.trim().slice(0, 60), username: u, bio: bio.trim().slice(0, 160), weight_lbs: w, height_inches: h, ...(birth ? { birth_date: birth } : {}) };
      await saveProfile(patch);
      onSaved({ ...profile, ...patch });
      onClose();
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Edit profile">
      <div className="space-y-4">
        {profile.avatar_url && (
          <div className="flex items-center gap-3 rounded-[14px] bg-surface-2 p-3">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={44} />
            <span className="flex-1 text-[0.875rem] text-ink-2">Profile photo</span>
            <Button size="sm" variant="danger" onClick={async () => {
              try { await removeAvatar(); onSaved({ ...profile, avatar_url: null }, "Photo removed"); onClose(); } catch (e) { setErr(errorText(e)); }
            }}>Remove</Button>
          </div>
        )}
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <Field label="Username" value={username} autoCapitalize="off" autoCorrect="off" maxLength={24} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} hint="Friends add you with this." />
        <Field label="Bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} placeholder="Optional" />
        <Field label="Birthday" type="text" inputMode="numeric" placeholder="MM / DD / YYYY" maxLength={14} value={bday} autoComplete="bday" onChange={(e) => setBday(maskBday(e.target.value))} hint="Only you can see this. It helps size your goal." />
        <Segmented label="Units" value={units} onChange={switchUnits} options={[{ value: "imperial", label: "ft · lb" }, { value: "metric", label: "cm · kg" }]} />
        {units === "metric" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Height cm" type="number" inputMode="numeric" value={cm} onChange={(e) => setCm(e.target.value)} />
          <Field label="Weight kg" type="number" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} />
        </div>
        ) : (
        <div className="grid grid-cols-3 gap-3">
          <Field label="Height ft" type="number" inputMode="numeric" value={ft} onChange={(e) => setFt(e.target.value)} />
          <Field label="in" type="number" inputMode="numeric" value={inch} onChange={(e) => setInch(e.target.value)} />
          <Field label="Weight lb" type="number" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        )}
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} onClick={save}>Save</Button>
      </div>
    </Sheet>
  );
}

function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function del() {
    setBusy(true); setErr("");
    const { data, error } = await browserSupabase.functions.invoke("delete-account", { body: {} });
    if (error || !(data as { ok?: boolean })?.ok) { setBusy(false); setErr("Couldn't delete your account. Try again in a minute."); return; }
    resetAnalytics();
    await forgetThisDevice();
    try { window.localStorage.clear(); } catch { /* storage disabled */ }
    await browserSupabase.auth.signOut().catch(() => {});
    window.location.replace("/get-started");
  }
  return (
    <Sheet open={open} onClose={() => { setConfirm(""); setErr(""); onClose(); }} title="Delete account">
      <p className="text-[0.9375rem] text-ink-2">This permanently deletes your account and everything in it: drinks, streaks, friends, coach history and paired tags. Groups and challenges you created pass to another member. It can&apos;t be undone.</p>
      <div className="mt-4"><Field label='Type DELETE to confirm' value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" autoCorrect="off" autoComplete="off" /></div>
      {err && <div className="mt-3"><Notice>{err}</Notice></div>}
      <Button variant="danger" size="lg" className="mt-4 w-full" loading={busy} disabled={confirm.trim().toUpperCase() !== "DELETE"} onClick={del}>Delete my account</Button>
    </Sheet>
  );
}
