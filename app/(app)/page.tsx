"use client";
import { SupplementChips, SupplementsSheet } from "@/components/supplements";
import { entrySupplements, fetchSupplementsToday, setEntrySupplement, supplementInfo } from "@/lib/supplements";
import { NotificationBell, RequestsRow } from "@/components/inbox";
import { ShortcutSheet, shortcutLabel, useLongPress, useShortcuts, type Shortcut } from "@/components/shortcuts";

import { scanTag, updateWidget, useIsNative } from "@/lib/native";
import type { ReactNode } from "react";
import { track } from "@/lib/analytics";
import { feedback } from "@/lib/feedback";

import { FathomMark, PageLoader } from "@/components/fathom-logo";

import { BottlesSheet, useBottles } from "@/components/bottles";
import { primaryOf } from "@/lib/bottles";
import { addSuppToRecent, readRecents, type Recent } from "@/lib/recents";
import { nutritionFor, readSavedDrinks, type Nutrition } from "@/lib/drink-db";
import { dropViews, HOME_READY, putView, readView, useCachedState } from "@/lib/view-cache";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildHydrationPlan, getPaceStatus } from "@/lib/hydrationPlan";
import {
  applyStreakFreeze, undoEntry, buildAchievements, drinkInfo, deleteEntry, updateEntryAmount, saveSettings, Entry, fetchOverview, fetchProfile, fetchTapOz, fetchSettings, fetchTodayEntries, fetchSchedule, minToHHMM, providerName, Schedule, DEFAULT_SCHEDULE, fmtDay, fmtOz, fmtTime,
  logWater, nowInTZ, pendingEntries, discardPending, flushOutbox, saveSnapshot, readSnapshot, Overview, Profile, Settings, errorText, refreshMyGoal,
  takeNewCheers, cheerFriend, fetchCrew, fetchMyCheersToday, holdHealthMirror, releaseHealthMirror, dailyAverageOz,
} from "@/lib/tally";
import { Button, Card, Dial, haptic, Icon, Label, Notice, SectionHeader, Sheet, toast } from "@/components/ui";
import { Moji, MojiName } from "@/components/tallymoji";
import { buildInsights, fetchHabitProfile, type HabitProfile, Insight } from "@/lib/habits";
import { TomorrowCard } from "@/components/tomorrow-card";
import { ReminderAsk } from "@/components/reminder-ask";
import { InstallPrompt } from "@/components/install-prompt";
import { FirstSipCard } from "@/components/first-sip-card";
import { announceLogged, useTourOpen } from "@/components/app-tour";
import { SmartGoal } from "@/components/smart-goal";
import { FillInCard } from "@/components/fill-in-card";
import { FirstWeek } from "@/components/first-week";
import { WeeklyRecap } from "@/components/weekly-recap";
import { ChallengeResultCard } from "@/components/challenges";
import { FasterLogCard } from "@/components/faster-log";
import { StreakRiskBanner, streakRisk, streakRiskDismissed } from "@/components/streak-risk";
import { WhyBubble } from "@/components/why-bubble";
import { motion, useReducedMotion } from "motion/react";
import { Burst } from "@/components/onboarding/fx";
import { useSession } from "@/components/app-shell";
import { AvatarLevel, useLevelUp } from "@/components/level";
import { AchievementUnlock } from "@/components/achievement-unlock";
import { celebrateFreezeEarned, celebrateGoal } from "@/lib/celebrate";
import { StreakSheet, freezeEarnedSinceLastSeen } from "@/components/streak-sheet";
import { computeLevel } from "@/lib/levels";

type Data = { settings: Settings; overview: Overview; entries: Entry[]; profile: Profile };

/** Ring colors by drink group. */
const RING = { water: "var(--hydro)", caffeine: "#F5A524", other: "#A78BFA" } as const;

export default function TodayPage() {
  const native = useIsNative();
  // Kept across visits so coming back paints at once while it refreshes. Yesterday's numbers are never shown as today's.
  useState(() => { const day = nowInTZ().toDateString(); if (readView("home.day") !== day) dropViews("home."); putView("home.day", day); return null; });
  const [data, setData] = useCachedState<Data | null>("home.data", null);
  const [schedule, setSchedule] = useCachedState<Schedule>("home.schedule", DEFAULT_SCHEDULE);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const bottles = useBottles();
  const primary = bottles ? primaryOf(bottles) : null;
  const [bottleSheet, setBottleSheet] = useState(false);
  const [shortcuts, saveShortcuts] = useShortcuts();
  const [recents, setRecents] = useState<Recent[]>(readRecents);
  const [bottlePick, setBottlePick] = useState(false);
  const pickRef = useRef<HTMLDivElement>(null);
  // Tapping anywhere outside the bottle picker (or Escape) closes it.
  useEffect(() => {
    if (!bottlePick) return;
    const down = (e: PointerEvent) => { if (!pickRef.current?.contains(e.target as Node)) setBottlePick(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setBottlePick(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [bottlePick]);
  useEffect(() => { const f = () => setRecents(readRecents()); window.addEventListener("tally:recents", f); window.addEventListener("storage", f); return () => { window.removeEventListener("tally:recents", f); window.removeEventListener("storage", f); }; }, []);
  const [shortcutSheet, setShortcutSheet] = useState(false);
  const [shortcutsTouched, setShortcutsTouched] = useState(() => { try { return !!localStorage.getItem("fathom.shortcuts.customized"); } catch { return true; } });
  const hold = useLongPress(() => { haptic(); setShortcutSheet(true); });
  const [streakSheet, setStreakSheet] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [now, setNow] = useState(() => nowInTZ());
  const [habits, setHabits] = useCachedState<HabitProfile | null>("habits", null);
  const [celebrate, setCelebrate] = useState(0);
  // 0139 card budget: each card reports whether it has something to say; pickCards decides who gets a slot.
  const [elig, setElig] = useCachedState<Partial<Record<CardKey, boolean>>>("home.elig", {});
  const report = useMemo(() => Object.fromEntries(CARD_KEYS.map((k) => [k, (v: boolean) => setElig((e) => (!!e[k] === v ? e : { ...e, [k]: v }))])) as Record<CardKey, (v: boolean) => void>, [setElig]);
  const tourOn = useTourOpen();
  // Undo for the log that crossed the goal; the goal toast carries it (0137).
  const pendingUndo = useRef<{ at: number; undo: () => void; id: string } | null>(null);
  const [burstOn, setBurstOn] = useState(false);
  const { userId } = useSession();
  const router = useRouter();
  // Cheers from friends since this device last looked: one toast, after the page settles (0044).
  useEffect(() => {
    if (!userId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    takeNewCheers(userId).then(async (cheers) => {
      if (!cheers.length || !alive) return;
      const who = new Set(cheers.map((c) => c.senderId ?? c.name));
      if (who.size > 1) {
        t = setTimeout(() => toast(`${who.size} friends cheered your goal`, { action: { label: "See", ariaLabel: "See your crew", onPress: () => router.push("/social") } }), 1200);
        return;
      }
      const { name, senderId } = cheers[0];
      // 0181: one-tap cheer back, only when cheer_friend would accept it (friend at goal, not cheered today). Fails to the plain toast.
      let canCheerBack = false;
      if (senderId && navigator.onLine !== false) {
        try {
          const [crew, mine] = await Promise.all([fetchCrew(1), fetchMyCheersToday()]);
          const p = crew.leaderboard.find((x) => x.id === senderId);
          canCheerBack = !!p && p.oz != null && p.goal_oz != null && p.oz >= p.goal_oz && !mine.has(senderId);
        } catch { canCheerBack = false; }
      }
      if (!alive) return;
      const first = name.split(" ")[0];
      t = setTimeout(() => toast(`${name} cheered your goal`, canCheerBack && senderId ? { action: { label: "Cheer back", ariaLabel: `Cheer ${first} back`, onPress: async () => {
        const r = await cheerFriend(senderId);
        track("cheer_back", { ok: !!r.ok });
        if (r.ok) { feedback("success", [12, 40, 12]); toast(`Cheered ${first}`); }
        else toast(r.error || `Couldn't cheer ${first}.`);
      } } } : {}), 1200);
    }).catch(() => {});
    return () => { alive = false; clearTimeout(t); };
  }, [userId, router]);
  const [pending, setPending] = useState<Entry[]>([]);
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [tapOz, setTapOz] = useCachedState<number | null>("profile.tapOz", null);
  const [suppsToday, setSuppsToday] = useCachedState<string[]>("home.supps", []);
  const [suppSheet, setSuppSheet] = useState(false);
  const [riskDismissBump, setRiskDismissBump] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    fetchHabitProfile().then(setHabits).catch(() => {});
  }, [setHabits]);

  // Lift the launch screen once there's something behind it (a short beat lets the cards settle).
  const showable = !!data || !!error;
  useEffect(() => { if (!showable) return; const t = setTimeout(() => window.dispatchEvent(new Event(HOME_READY)), 250); return () => clearTimeout(t); }, [showable]);

  const loadSeq = useRef(0);
  const freezeRun = useRef<Promise<void> | null>(null);
  const freezeToast = useRef(false);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current; // only the newest load may write state (0099)
    try {
      await refreshMyGoal().catch(() => {});
      // Streak freeze (0031): once per app open. Every load waits for it so the streak already reflects it,
      // and whichever load lands shows the toast (an overlapping newer load would otherwise drop it).
      freezeRun.current ??= applyStreakFreeze().then((r) => { if (r.applied) freezeToast.current = true; }).catch(() => {});
      await freezeRun.current;
      const [settings, overview, entries, profile, schedule] = await Promise.all([fetchSettings(), fetchOverview(7), fetchTodayEntries(), fetchProfile(), fetchSchedule()]);
      if (seq !== loadSeq.current) return;
      setSchedule(schedule);
      fetchTapOz().then((t) => { setTapOz(t); putView("level.tapOz", t); }).catch(() => {});
      if (settings.supplements.length) fetchSupplementsToday().then(setSuppsToday).catch(() => {});
      const next = { settings, overview, entries, profile };
      setData(next);
      // Profile, Level and Log open from the same numbers.
      putView("profile.profile", profile); putView("profile.settings", settings); putView("profile.overview", overview);
      putView("level.overview", overview); putView("log.settings", settings);
      if (freezeToast.current) { freezeToast.current = false; toast(`Streak freeze used for yesterday. ${overview.current_streak} ${overview.current_streak === 1 ? "day" : "days"} and counting.`); }
      saveSnapshot(userId, next);
      setOfflineSince(null);
      setError("");
    } catch (e) {
      if (seq !== loadSeq.current) return;
      const snap = readSnapshot<Data>(userId);
      if (snap && !navigator.onLine) { setData((d) => d ?? snap.data); setOfflineSince(snap.at); }
      else setError(errorText(e));
    }
  }, [userId, setData, setSchedule, setTapOz, setSuppsToday]);

  useEffect(() => {
    const refreshPending = () => setPending(pendingEntries(userId));
    // Mount only flushes (the load effect below does the first load); reload just when something synced (0099).
    const flush = async () => { const n = await flushOutbox(); if (n) toast("Offline logs synced"); refreshPending(); return n; };
    const onOnline = async () => { await flush(); load(); };
    refreshPending();
    if (navigator.onLine) void flush().then((n) => { if (n) load(); });
    window.addEventListener("tally:outbox", refreshPending);
    window.addEventListener("online", onOnline);
    return () => { window.removeEventListener("tally:outbox", refreshPending); window.removeEventListener("online", onOnline); };
  }, [userId, load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    load();
    const onVis = () => { if (document.visibilityState === "visible") { load(); setNow(nowInTZ()); } };
    const onTz = () => { load(); setNow(nowInTZ()); }; // zone changed and the profile is re-synced (0102)
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("tally:tz", onTz);
    window.addEventListener("tally:avatar", load);
    window.addEventListener("tally:bottles", load);
    const tick = setInterval(() => setNow(nowInTZ()), 60_000);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("tally:tz", onTz); window.removeEventListener("tally:avatar", load); window.removeEventListener("tally:bottles", load); clearInterval(tick); };
  }, [load]);

  // 0157: one toast when a streak freeze is earned (never on the very first load), queued after celebrations.
  const bankedNow = data?.overview.freezes_banked;
  useEffect(() => {
    if (bankedNow == null || !userId) return;
    if (freezeEarnedSinceLastSeen(bankedNow, userId)) celebrateFreezeEarned();
  }, [bankedNow, userId]);
  const achievements = useMemo(() => (data ? buildAchievements(data.overview) : null), [data]);
  const level = useMemo(() => (achievements && tapOz !== null ? computeLevel(achievements, tapOz) : null), [achievements, tapOz]);
  useLevelUp(level);

  const allEntries = useMemo(() => {
    const ids = new Set(data?.entries.map((e) => e.id));
    return [...pending.filter((p) => !ids.has(p.id)), ...(data?.entries ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [data, pending]);
  const todayOz = useMemo(() => allEntries.reduce((s, e) => s + Number(e.amount_oz), 0), [allEntries]);
  // Split today's total by drink group for the ring colors.
  const mix = useMemo(() => {
    const m = { water: 0, caffeine: 0, other: 0 };
    for (const e of allEntries) m[drinkInfo(e.drink_type).group] += Number(e.amount_oz);
    return m;
  }, [allEntries]);

  const pace = useMemo(() => {
    if (!data) return null;
    const goal = data.overview.today_goal_oz ?? data.settings.daily_goal_oz;
    const { bottle_size_oz } = data.settings;
    // Fixed 7 AM – 11 PM without a wearable; tailored to real wake/bed times with one.
    const wake_time = minToHHMM(schedule.wake_minute), sleep_time = minToHHMM(schedule.bed_minute);
    const plan = buildHydrationPlan({ dailyGoalOz: goal, wakeTime: wake_time, sleepTime: sleep_time });
    const status = getPaceStatus({ plan, currentOz: todayOz, dailyGoalOz: goal, now, wakeTime: wake_time, sleepTime: sleep_time, bottleSizeOz: bottle_size_oz });
    return { plan, status };
  }, [data, todayOz, now, schedule]);

  // Analytics: first time today's goal is reached (once per day per device).
  useEffect(() => {
    if (!data) return;
    const goalOz = data.overview.today_goal_oz ?? data.settings.daily_goal_oz;
    if (todayOz < goalOz) return;
    const key = `fathom_goal_hit_${new Date().toDateString()}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { return; }
    track("goal_hit", { goal_oz: Math.round(goalOz), streak: data.overview.current_streak });
    // Goal-hit moment, once per day per device (0025). The overview streak already includes today once it's hit.
    const n = data.overview.current_streak;
    const pu = pendingUndo.current;
    const u = pu && Date.now() - pu.at < 10_000 ? pu.undo : undefined;
    pendingUndo.current = null;
    celebrateGoal(n, u, pu ? () => releaseHealthMirror(pu.id) : undefined);
    // No cleanup on purpose: the next data refresh re-runs this effect and must not cancel the moment.
    setTimeout(() => { setCelebrate((c) => c + 1); setBurstOn(true); }, 0);
    setTimeout(() => setBurstOn(false), 1300);
  }, [data, todayOz]);

  async function quickLog(oz: number, name?: string, id?: string, drinkType?: Shortcut["drink"], recent = true, nutrition?: Nutrition, supplements?: string[]) {
    setBusy(oz); setBusyId(id ?? null);
    try {
      const r = await logWater(oz, { bottleName: name, drinkType, recent, nutrition, supplements });
      setRecents(readRecents());
      announceLogged(); // 0192: the tour's log step listens; an offline (queued) log counts too
      // The log that crosses the goal gets the goal-hit toast and haptic instead (fired once the reload lands, 0025).
      const goalOz = data ? data.overview.today_goal_oz ?? data.settings.daily_goal_oz : Infinity;
      const crosses = !r.queued && todayOz < goalOz && todayOz + oz >= goalOz;
      const undo = () => void undoLog(r.id);
      // Apple Health has no delete, so its copy waits until this log's Undo has left the screen (0144).
      holdHealthMirror(r.id);
      const onGone = () => releaseHealthMirror(r.id);
      if (!crosses) {
        haptic();
        toast(`+${fmtOz(oz, 1)} oz${name ? ` · ${name}` : ""} ${r.queued ? "saved offline" : "logged"}`, { action: { label: "Undo", ariaLabel: "Undo log", onPress: undo }, onGone });
      } else {
        // eslint-disable-next-line react-hooks/purity -- event handler, not render
        pendingUndo.current = { at: Date.now(), undo, id: r.id };
      }
      await load();
      // The goal moment plays once per day per device. If it didn't claim this log's Undo, offer it on a plain toast.
      if (crosses) setTimeout(() => {
        if (pendingUndo.current?.undo !== undo) return;
        pendingUndo.current = null;
        haptic();
        toast(`+${fmtOz(oz, 1)} oz${name ? ` · ${name}` : ""} logged`, { action: { label: "Undo", ariaLabel: "Undo log", onPress: undo }, onGone });
      }, 400);
    } catch (e) {
      setError(errorText(e));
      if (tourOn) toast(errorText(e)); // the inline notice sits under the tour's dim layer (0192)
    } finally {
      setBusy(null); setBusyId(null);
    }
  }

  /** Undo from the log toast (0137). Offline copies are removed locally; a failed server delete keeps the entry. */
  async function undoLog(id: string) {
    haptic(8);
    try {
      await undoEntry(id);
      toast("Removed");
    } catch {
      toast("Couldn't undo. Delete it from Activity.");
    }
    await load();
  }

  /** Attach/detach a supplement on a log. No daily limit. */
  async function toggleSupplement(entry: Entry, key: string, on: boolean) {
    const info = supplementInfo(key);
    if (!info) return;
    await toggleAddition(entry, info.label, on, () => setEntrySupplement(entry.id, key, on), key);
    if (on) { toast(`${info.label} logged. Nice work.`); addSuppToRecent(Number(entry.volume_oz ?? entry.amount_oz), entry.drink_type ?? "water", key); }
    fetchSupplementsToday().then(setSuppsToday).catch(() => {});
  }

  async function toggleAddition(entry: Entry, name: string, on: boolean, save: () => Promise<void>, type?: string) {
    const strip = (e: Entry) => (e.additions ?? []).filter((a) => a.addition_name !== name);
    const patch = (e: Entry): Entry => {
      if (e.id === entry.id) return { ...e, additions: on ? [...strip(e), { id: `local-${name}`, addition_name: name, addition_type: type }] : strip(e) };
      return e; // no once-a-day limit: other logs keep theirs
    };
    const before = data?.entries;
    setData((d) => (d ? { ...d, entries: d.entries.map(patch) } : d));
    setSelected((cur) => (cur ? patch(cur) : cur));
    haptic(on ? [12, 40, 12] : 8);
    try {
      await save();
      toast(`${name} ${on ? "added" : "removed"}`);
    } catch (err) {
      setData((d) => (d && before ? { ...d, entries: before } : d));
      setSelected((cur) => (cur && cur.id === entry.id ? { ...cur, additions: entry.additions } : cur));
      toast(errorText(err));
    }
  }

  async function removeSelected() {
    if (!selected) return;
    setDeleting(true);
    try {
      if (selected.pending) discardPending(selected.id); else await deleteEntry(selected.id);
      toast("Entry deleted");
      setSelected(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setDeleting(false);
    }
  }

  if (!data || !pace) {
    return (
      <div className="space-y-4 pt-16">
        {error ? <Notice>{error}</Notice> : <PageLoader className="min-h-[65dvh]" />}
      </div>
    );
  }

  const { settings, overview, profile } = data;
  const quickOz = primary?.size_oz ?? settings.bottle_size_oz;
  const entries = allEntries;
  const goal = overview.today_goal_oz ?? settings.daily_goal_oz;
  const progress = todayOz / goal;
  const s = pace.status;
  const paceTone =
    s.state === "goal-complete" || s.state === "ahead" || s.state === "on-pace" ? "good"
      : s.state === "behind" ? (s.deltaOz > -settings.bottle_size_oz ? "warn" : "bad") : "hydro";
  const toneColor = { good: "var(--good)", warn: "var(--warn)", bad: "var(--bad)", hydro: "var(--hydro)" }[paceTone];
  const paceLabel = { good: s.state === "goal-complete" ? "Goal hit" : s.state === "ahead" ? "Ahead" : "On pace", warn: "Slightly behind", bad: "Behind", hydro: s.state === "before-window" ? "Not started" : "Day done" }[paceTone];
  const paceMoji: MojiName = s.state === "goal-complete" ? "party" : s.state === "ahead" ? "rocket" : s.state === "on-pace" ? "check" : s.state === "behind" ? "hourglass" : s.state === "before-window" ? "sunrise" : "moon";
  const last7 = overview.daily;
  // Average over days since the first log (matches Trends), so new accounts aren't averaged over empty pre-signup days.
  const tracked = overview.first_day ? last7.filter((d) => d.date >= overview.first_day!) : last7;
  const weekAvg = dailyAverageOz(tracked.length ? tracked : last7, overview.today);
  const streak = overview.current_streak;
  const banked = overview.freezes_banked ?? 0;
  const yDay = new Date(Date.parse(overview.today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  const savedByFreeze = !!overview.frozen_days?.includes(yDay);
  const risk = streakRisk({ streak, todayOz, goal, quickOz, paceState: s.state, bedMinute: schedule.bed_minute, now });
  void riskDismissBump; // re-read the dismissal after the banner's X
  const riskBanner = risk.atRisk && !streakRiskDismissed(overview.today);
  const left = Math.max(0, goal - todayOz);
  // Day one: the first screen after signup is a start line, not a deficit (0024).
  const isFirstDay = !overview.first_day || overview.first_day === overview.today;
  const noLogsEver = !overview.first_day && entries.length === 0;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const bedMin = schedule.bed_minute < 360 ? schedule.bed_minute + 1440 : schedule.bed_minute;
  const lateStart = noLogsEver && nowMin >= bedMin - 120;
  // Day-1 backfill prompt (0138): never logged, account under a day old, and the day is at least an hour in.
  const firstSipEligible = noLogsEver && now.getTime() - new Date(profile.created_at).getTime() < 864e5 && nowMin >= schedule.wake_minute + 60;
  const firstDayIdx = overview.first_day ? last7.findIndex((d) => d.date >= overview.first_day!) : last7.length - 1;
  const firstWeek = firstDayIdx > 0 || isFirstDay; // some of the last 7 days are before signup
  const dayOfFirstWeek = (firstWeek ? last7.slice(Math.max(0, firstDayIdx)) : last7).length;
  // This week = Monday to Sunday, filling in as the days go by (the recap at the bottom covers last week).
  const todayMs = Date.parse(overview.today + "T12:00:00Z");
  const dow = (new Date(todayMs).getUTCDay() + 6) % 7; // Monday = 0
  const calWeek = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(todayMs + (i - dow) * 864e5).toISOString().slice(0, 10);
    const d = last7.find((x) => x.date === date);
    const before = !!overview.first_day && date < overview.first_day;
    return { date, oz: d?.oz ?? 0, goal: d?.goal, future: i > dow, before, isToday: i === dow };
  });
  const weekDays = calWeek.slice(0, dow + 1).filter((d) => !d.before);
  // Week summary (0160): past days in the window, plus today only once it's at goal, so mornings don't read "6 of 7".
  const todayAtGoal = goal > 0 && todayOz >= goal;
  const pastWeek = weekDays.slice(0, -1);
  const weekElapsed = pastWeek.length + (todayAtGoal ? 1 : 0);
  const weekGoalDays = pastWeek.filter((d) => d.oz >= (d.goal ?? goal)).length + (todayAtGoal ? 1 : 0);
  const todayPct = goal > 0 ? Math.floor((todayOz / goal) * 100) : 0;
  // Dial context line (0056): the next move instead of a second percentage.
  const clock12 = (m: number) => { const n = ((m % 1440) + 1440) % 1440, h = Math.floor(n / 60); return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  // Has a checkpoint's time gone by? Measured from wake so late bedtimes past midnight still work (0029).
  const sinceWake = (((now.getHours() * 60 + now.getMinutes() - schedule.wake_minute) % 1440) + 1440) % 1440;
  const cpPassed = (fraction: number) => s.state === "after-window" || (s.state !== "before-window" && sinceWake >= fraction * pace.plan.windowMinutes);
  const dayOver = s.state === "after-window" && todayOz < goal;
  const nowHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  // Before wake the Pace tile shows when the day starts and the first checkpoint instead of "+0" (0130).
  const wakeClock = clock12(schedule.wake_minute);
  const firstCp = pace.plan.checkpoints[0] ?? null;
  const hhmmToMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  // 0177: tomorrow's card uses the usual wake time, not today's measured one (a one-off late morning shouldn't carry over).
  const tomorrowWake = schedule.woke_today && schedule.usual_wake_minute != null ? schedule.usual_wake_minute : schedule.wake_minute;
  const tomorrowCp = tomorrowWake === schedule.wake_minute ? firstCp
    : buildHydrationPlan({ dailyGoalOz: goal, wakeTime: minToHHMM(tomorrowWake), sleepTime: minToHHMM(schedule.bed_minute) }).checkpoints[0] ?? null;
  const nextCp = pace.plan.checkpoints.find((c) => c.time > nowHHMM && todayOz < c.targetOz);
  const dialLine: { text: string; color: string } =
    todayOz >= goal ? { text: "Goal hit", color: "var(--good)" }
      : s.state === "before-window" ? { text: `Day starts at ${clock12(schedule.wake_minute)}`, color: "var(--text-2)" }
      // Only a "by {time}" target when it's one normal drink away (<= 24 oz, same cap as 0023/0078); never a catch-up chug.
      : s.state !== "after-window" && nextCp && nextCp.targetOz - todayOz <= 24 ? { text: `${fmtOz(nextCp.targetOz - todayOz)} oz by ${nextCp.label}`, color: noLogsEver ? "var(--hydro)" : toneColor }
      : { text: `${fmtOz(goal - todayOz)} oz to go`, color: "var(--hydro)" };
  // One VoiceOver sentence for the dial (0032).
  const paceSentence = todayOz >= goal ? "Goal hit"
    : s.state === "before-window" || s.state === "after-window" ? dialLine.text
    : s.deltaOz < -1 ? `${fmtOz(-s.deltaOz)} ounces behind where you should be by now`
    : s.state === "ahead" ? "Ahead of pace" : "On pace"; // 0191: no amount when ahead
  const dialLabel = `Hydration: ${fmtOz(todayOz)} of ${fmtOz(goal)} ounces, ${Math.round((todayOz / Math.max(1, goal)) * 100)} percent. ${paceSentence}.`;
  const daysIn = overview.first_day ? (Date.parse(overview.today + "T12:00:00Z") - Date.parse(overview.first_day + "T12:00:00Z")) / 864e5 : 0;
  const showLegend = daysIn < 3;
  // 0148: an average needs two finished days before it means anything.
  const avgBuilding = daysIn < 2;
  // Coach tip counts logging days from the first log (0030a).
  // 0107: no logs yet means no rhythm to report, even if a stale habit profile says otherwise. The card stays (tour target) with its generic copy.
  const tip: Insight | null = habits && overview.first_day ? buildInsights(habits, { trackedDays: overview.first_day ? Math.round(daysIn) + 1 : 0 })[0] ?? null : null;
  async function answerCreatine(yes: boolean) {
    if (yes) { setSuppSheet(true); return; }
    setData((d) => (d ? { ...d, settings: { ...d.settings, takes_creatine: false } } : d));
    try { await saveSettings({ takes_creatine: false }); } catch (e) { setError(errorText(e)); }
  }
  const canAskReminders = !tourOn && !offlineSince && (!!overview.first_day || entries.length > 0) && daysIn <= 14;
  // 0171a: end of a first-week day (goal hit, or within 2 h of sleep on the wake-day clock) -> say when tomorrow starts.
  const tomorrowEligible = !tourOn && !offlineSince && daysIn < 7 && !!firstCp
    && (todayAtGoal || s.state === "after-window" || (s.state !== "before-window" && sinceWake >= pace.plan.windowMinutes - 120));
  const cards = pickCards({
    risk: riskBanner, fillIn: !offlineSince && !!elig.fillIn, emptyDay: todayOz === 0, firstSip: !!elig.firstSip,
    // 0170: the reminder ask leads the feed right after the first win; it isn't a promo.
    reminderAsk: !!elig.reminderAsk && canAskReminders,
    tomorrow: tomorrowEligible,
    firstWeek: !!elig.firstWeek, recap: !!elig.recap,
    // 0193: a challenge I joined just finished; after the recap. Not a promo.
    challenge: !tourOn && !!elig.challenge,
    install: !native && !isFirstDay && !!elig.install,
    creatine: settings.takes_creatine == null && !settings.supplements.length && entries.length > 0 && daysIn >= 3,
    // 0189: native-only widget/Siri promo, last in the feed.
    fasterLog: native && !tourOn && !!elig.fasterLog,
  });
  // The why bubble: today's longest real workout (sauna and steam sync as workouts too), and what was logged before 7 PM.
  const workoutToday = (overview.today_adjustments ?? [])
    .filter((a) => a.kind === "workout" && !a.detail?.dismissed && !/sauna|steam/i.test(a.detail?.activity ?? ""))
    .map((a) => ({ minutes: a.detail?.minutes, activity: a.detail?.activity }))
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))[0] ?? null;
  const earlyOz = entries.filter((e) => new Date(e.created_at).getHours() < 19).reduce((t, e) => t + Number(e.amount_oz), 0);
  const inFeed = (k: FeedKey) => cards.feed.includes(k);
  const day1Pace = noLogsEver || (isFirstDay && s.state === "after-window");

  return (
    <div>
      <h1 className="sr-only">Home</h1>
      <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pb-3 pt-[calc(env(safe-area-inset-top)+20px)]">
        <div className="flex items-center gap-2 justify-self-start"><Link href="/profile" aria-label={level ? `Profile, level ${level.level}` : "Profile"}><AvatarLevel name={profile.display_name} url={profile.avatar_url} info={level} /></Link><Link href="/pair-chip" data-tour="tags" aria-label="Fathom tag" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="tag" size={18} /></Link></div>
        <div className="flex flex-col items-center">
          <p className="flex items-center gap-1.5" aria-label="Fathom">
            <FathomMark size={18} />
            <span className="num text-[17px] font-bold uppercase leading-none" style={{ letterSpacing: "0.3em", marginRight: "-0.3em" }}>Fathom</span>
          </p>
          <p className="mt-1 text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-ink-3">{new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</p>
        </div>
        <div className="justify-self-end"><NotificationBell /></div>
      </header>
      {!tourOn && <RequestsRow />}

      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      {offlineSince && <div className="mt-3"><Notice tone="info">You&apos;re offline. Showing your last update; new logs will sync when you reconnect.</Notice></div>}
      <WidgetSync todayOz={todayOz} goal={goal} streak={streak} day={overview.today} dayDone={dayOver || todayOz >= goal}
        bottleOz={quickOz} next={s.state !== "after-window" && nextCp ? { oz: nextCp.targetOz, time: nextCp.time, label: nextCp.label } : null} />
      {/* Mounted whenever the top slot is free too, so its "streak safe" flash can play after the goal lands. */}
      {(cards.top === "risk" || !cards.top) && (
        <StreakRiskBanner risk={risk} streak={streak} banked={banked} todayOz={todayOz} quickOz={quickOz} today={overview.today}
          busy={busy === quickOz} onLog={() => quickLog(quickOz, primary?.name)} onDismiss={() => setRiskDismissBump((n) => n + 1)} />
      )}
      <FillInCard overview={overview} todayOz={todayOz} expectedOz={s.expectedOz} firstDay={overview.first_day} show={cards.top === "fillIn"} onEligible={report.fillIn} />
      <FirstSipCard eligible={firstSipEligible} wakeMinute={schedule.wake_minute} bottleOz={quickOz} onLogged={load} onVisible={report.firstSip} show={cards.top === "firstSip"} />

      <section data-tour="dial" className="relative mt-4 flex flex-col items-center">
        {burstOn && <div className="pointer-events-none absolute left-0 right-0 top-0 h-[264px]" aria-hidden><Burst key={celebrate} count={36} spread={200} duration={1.2} colors={["#3a7fb3", "#7fc3a4", "#9fd3ef", "#e6f4fb"]} /></div>}
        <Dial value={progress} size={264} stroke={16} marker={s.expectedOz / goal} label={dialLabel} pulse={celebrate}
          segments={[{ value: mix.water / goal, color: RING.water }, { value: mix.caffeine / goal, color: RING.caffeine }, { value: mix.other / goal, color: RING.other }]}>
          <Label className="mb-1">Hydration</Label>
          <p className="num text-[76px] font-bold leading-[0.9]">{fmtOz(todayOz)}</p>
          <p className="num mt-1 text-[17px] font-semibold uppercase tracking-wider text-ink-2">of {fmtOz(goal)} oz</p>
          <p className="mt-2 h-[20px] text-[0.9375rem] font-semibold leading-[20px]" style={{ color: dialLine.color }}>{dialLine.text}</p>
        </Dial>
        {/* Sits in the empty corner beside the ring, so it costs no height. */}
        <WhyBubble today={overview.today} waterOz={mix.water} todayOz={todayOz} drinks={entries.length} earlyOz={earlyOz} goalOz={goal} weekGoalDays={weekGoalDays} gender={profile.gender} weightLbs={profile.weight_lbs}
          workout={workoutToday} hour={now.getHours()} dayOver={s.state === "after-window"} className="absolute -top-1 right-0" />
        {(mix.caffeine > 0 || mix.other > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[0.75rem] text-ink-2">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: RING.water }} />Water <span className="num text-ink">{fmtOz(mix.water)}</span></span>
            {mix.caffeine > 0 && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: RING.caffeine }} />Coffee &amp; tea <span className="num text-ink">{fmtOz(mix.caffeine)}</span></span>}
            {mix.other > 0 && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: RING.other }} />Other drinks <span className="num text-ink">{fmtOz(mix.other)}</span></span>}
          </div>
        )}
        {showLegend && <p className="mt-2 flex items-center gap-2 text-[0.75rem] text-ink-3"><span className="inline-block h-2.5 w-0.5 rounded bg-ink" /> where you should be by now</p>}
        {lateStart && <p className="mt-2 max-w-[300px] text-center text-[0.8125rem] text-ink-2">Late start. Log what you can tonight; tomorrow is your first full day.</p>}
      </section>

      <section className="mt-4 grid grid-cols-3 gap-2.5">
{day1Pace ? (
          <StatTile color="var(--hydro)" caption="Today's pace"
            dial={<Dial value={noLogsEver ? 0 : Math.min(1, todayOz / goal)} size={58} stroke={5} color="var(--hydro)"><Moji name="sunrise" size={26} /></Dial>}
            value={<>Day 1</>} spoken="Day 1"
            sub={noLogsEver ? "Log your first drink" : `Day 1 · ${fmtOz(todayOz)} oz in`} />
        ) : (
                <StatTile color={toneColor} caption="Today's pace"
            dial={<Dial value={Math.min(1, todayOz / Math.max(1, s.expectedOz))} size={58} stroke={5} color={toneColor}><Moji name={paceMoji} size={26} /></Dial>}
            value={s.state === "before-window"
              ? <>{wakeClock.split(" ")[0]}<small> {wakeClock.split(" ")[1]}</small></>
              : paceLabel === "On pace" ? <>On pace</> // 0148: no minus sign next to a check
              : paceLabel === "Goal hit" ? <>Done</> // 0183: no surplus "+N oz" once the goal is met
              : paceLabel === "Ahead" ? <>Ahead</> // 0191: no "+N oz" for drinking ahead of the curve
              : <>{s.deltaOz >= 0 ? "+" : "−"}{fmtOz(Math.abs(s.deltaOz))}<small> oz</small></>}
            spoken={s.state === "before-window" ? `Day starts ${wakeClock}` : paceLabel === "On pace" ? "On pace" : paceLabel === "Goal hit" ? "Done" : paceLabel === "Ahead" ? "Ahead" : `${s.deltaOz >= 0 ? "plus" : "minus"} ${fmtOz(Math.abs(s.deltaOz))} ounces`}
            sub={s.state === "before-window" && firstCp ? `First checkpoint ${clock12(hhmmToMin(firstCp.time))}` : ({ "Goal hit": "Goal hit today", Ahead: "Ahead of schedule", "On pace": "Right on schedule", "Slightly behind": "A bit behind schedule", Behind: "Behind schedule", "Not started": "Your day starts soon", "Day done": left > 0 && streak > 0 ? `${fmtOz(left)} oz short today` : "Day's wrapped up" } as Record<string, string>)[paceLabel] ?? paceLabel} />
        )}
        <StatTile color="var(--warn)" caption="Streak" onClick={() => setStreakSheet(true)} label={`Streak, ${streak} ${streak === 1 ? "day" : "days"}. Open streak details`}
          dial={<motion.div key={risk.atRisk ? "risk" : "calm"} initial={false} animate={risk.atRisk && !reduceMotion ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={{ duration: 0.6 }}>
            <Dial value={Math.min(1, streak / 7)} size={58} stroke={5} color="var(--warn)"><Moji name="flame" size={26} gray={!streak} /></Dial>
          </motion.div>}
          value={<>{streak}<small> {streak === 1 ? "day" : "days"}</small></>} spoken={`${streak} ${streak === 1 ? "day" : "days"}`}
          sub={risk.atRisk ? (risk.safe ? `${fmtOz(risk.left)} oz to keep it` : "Resets at midnight") : streak && savedByFreeze ? "Saved by a freeze" : streak ? "Goal hit in a row" : "Hit today's goal to start"} />
        <StatTile color="var(--hydro)" caption="7-day average"
          dial={<Dial value={avgBuilding ? 0 : Math.min(1, weekAvg / goal)} size={58} stroke={5} color="var(--hydro)"><Moji name="calendar" size={26} /></Dial>}
          value={avgBuilding ? <>—</> : <>{fmtOz(weekAvg)}<small> oz</small></>} spoken={avgBuilding ? "not ready yet" : `${fmtOz(weekAvg)} ounces`}
          sub={avgBuilding ? "Builds over your first week" : weekAvg >= goal ? "At your daily goal" : `${Math.round((weekAvg / Math.max(1, goal)) * 100)}% of daily goal`} />
      </section>

      {(bottles?.length ?? 0) >= 1 ? (
        <div ref={pickRef} className="relative">
        <section data-tour="quick" className="no-scrollbar -mx-5 mt-4 flex snap-x scroll-px-5 gap-2.5 overflow-x-auto px-5">
          {/* One box for every saved bottle; with several, it opens a picker. */}
          <button type="button" disabled={busy !== null} aria-expanded={bottles!.length > 1 ? bottlePick : undefined}
            onClick={() => { if (bottles!.length === 1) quickLog(bottles![0].size_oz, bottles![0].name, bottles![0].id, undefined, false); else setBottlePick((v) => !v); }}
            aria-label={bottles!.length === 1 ? `+${fmtOz(bottles![0].size_oz)} oz, log from ${bottles![0].name}` : "Log from one of your bottles"}
            className="flex h-11 shrink-0 snap-start items-center gap-1.5 self-center whitespace-nowrap rounded-full bg-hydro px-4 text-[0.9375rem] font-semibold text-white transition active:scale-95 disabled:opacity-60">
            <Moji name="bottle" size={20} />
            {busyId?.startsWith("bt:") ? "Logging…" : bottles!.length === 1 ? `+${fmtOz(bottles![0].size_oz)} oz ${bottles![0].name}` : "My bottles"}
            {bottles!.length > 1 && <Icon name="chevron" size={12} className={`shrink-0 transition ${bottlePick ? "-rotate-90" : "rotate-90"}`} />}
          </button>
          {recents.map((r, i) => {
            const base = r.name ? `+${fmtOz(r.oz)} ${r.name}` : r.drink === "water" ? `+${fmtOz(r.oz)} oz` : `+${fmtOz(r.oz)} ${drinkInfo(r.drink).label}`;
            const label = r.supps?.length ? `${base} + ${r.supps.map((k) => supplementInfo(k)?.label ?? k).join(" + ")}` : base;
            const moji = drinkInfo(r.drink).moji;
            return (
              <button key={`${r.drink}${r.oz}${r.code ?? ""}${(r.supps ?? []).join(",")}`} type="button" disabled={busy !== null} onClick={() => { const db = r.code ? readSavedDrinks().find((d) => d.code === r.code) : undefined; quickLog(r.oz, r.name ?? (r.drink === "water" ? undefined : drinkInfo(r.drink).label), `rc${i}`, r.drink, true, db ? nutritionFor(db, r.oz) : undefined, r.supps); }}
                aria-label={`${label}, log again`}
                className="flex h-11 max-w-[220px] shrink-0 snap-start items-center self-center truncate rounded-full bg-surface-3 px-4 text-[0.9375rem] font-semibold text-ink-2 transition active:scale-95 disabled:opacity-60">{busyId === `rc${i}` ? "Logging…" : <><Moji name={moji} size={19} className="mr-1.5" />{label}</>}</button>
            );
          })}
          <Link href="/manual-log" aria-label="Custom amount" className="flex h-11 shrink-0 items-center self-center rounded-full border border-dashed border-ink/25 px-4 text-[0.9375rem] font-semibold text-ink-2">Custom</Link>
          {bottles!.length === 1 && (
            <button type="button" onClick={() => setBottleSheet(true)} aria-label="Add a bottle"
              className="flex h-11 shrink-0 items-center gap-1 self-center rounded-full border border-dashed border-ink/25 px-4 text-[0.9375rem] font-semibold text-ink-2 active:scale-95"><Icon name="plus" size={16} /> Bottle</button>
          )}
          {native && (
            <button type="button" aria-label="Scan your Fathom tag" onClick={async () => { const path = await scanTag(); if (path) window.location.href = path; }}
              className="flex h-11 shrink-0 items-center gap-1.5 self-center rounded-full bg-surface-3 px-4 text-[0.9375rem] font-semibold text-ink-2 active:scale-95"><Icon name="tag" size={16} /> Scan tag</button>
          )}
        </section>
        {bottlePick && bottles!.length > 1 && (
          <div role="menu" aria-label="Pick a bottle" className="absolute left-0 top-full z-30 mt-2 w-[240px] overflow-hidden rounded-[18px] border border-line bg-surface shadow-[0_10px_30px_rgba(0,0,0,0.16)]">
            {[...bottles!].sort((x, y) => Number(y.is_primary) - Number(x.is_primary)).map((bt) => (
              <button key={bt.id} role="menuitem" type="button" disabled={busy !== null}
                onClick={() => { setBottlePick(false); quickLog(bt.size_oz, bt.name, `bt:${bt.id}`, undefined, false); }}
                className="flex min-h-12 w-full items-center gap-2.5 border-b border-line px-3 text-left last:border-b-0 active:bg-surface-2 disabled:opacity-60">
                <Moji name="bottle" size={20} />
                <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold text-ink">{bt.name}</span>
                <span className="num shrink-0 text-[0.875rem] font-semibold text-hydro">+{fmtOz(bt.size_oz)} oz</span>
              </button>
            ))}
            <button role="menuitem" type="button" onClick={() => { setBottlePick(false); setBottleSheet(true); }}
              className="flex min-h-11 w-full items-center gap-2 px-3 text-[0.8125rem] font-semibold text-ink-2 active:bg-surface-2"><Icon name="edit" size={14} /> Manage bottles</button>
          </div>
        )}
        </div>
      ) : (
        <>
          <button type="button" onClick={() => setBottleSheet(true)} className="mt-4 flex min-h-11 w-full items-center gap-2 text-left text-[0.8125rem] text-ink-2 active:opacity-70">
            <Moji name="bottle" size={18} />
            <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-ink">{primary?.name ?? "My bottle"}</span> · {fmtOz(quickOz)} oz</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 font-semibold text-hydro"><span className="dt-lg-hide">Add bottle</span><span className="hidden dt-lg-show h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-ink"><Icon name="plus" size={18} /><span className="sr-only">Add bottle</span></span><Icon name="chevron" size={14} className="dt-lg-hide" /></span>
          </button>
          <section data-tour="quick" className="mt-2 flex gap-3">
            <Button variant="hydro" size="lg" className="flex-1 whitespace-nowrap" loading={busy === quickOz} onClick={() => quickLog(quickOz, primary?.name)} aria-label={`+${fmtOz(quickOz)} oz, log${primary?.name ? ` from ${primary.name}` : ""}`}>
              <Icon name="bottle" size={18} /> +{fmtOz(quickOz)} oz
            </Button>
            {shortcuts.map((sc, i) => (
              <Button key={i} variant="secondary" size="lg" className="min-w-0 flex-1 whitespace-nowrap px-3" {...hold.handlers}
                loading={busyId === `sc${i}`} disabled={busy !== null}
                onClick={() => { if (hold.fired.current) return; quickLog(sc.oz, sc.drink === "water" ? undefined : drinkInfo(sc.drink).label, `sc${i}`, sc.drink); }}
                aria-label={`${shortcutLabel(sc)}, log. Press and hold to customize`}><span className="truncate">{shortcutLabel(sc)}</span></Button>
            ))}
            <Link href="/manual-log" aria-label="Custom amount" className="grid h-14 w-14 place-items-center rounded-full bg-surface-3"><Icon name="edit" size={18} /></Link>
            {native && (
              <button type="button" aria-label="Scan your Fathom tag" onClick={async () => { const path = await scanTag(); if (path) window.location.href = path; }}
                className="grid h-14 w-14 place-items-center rounded-full bg-surface-3"><Icon name="tag" size={18} /></button>
            )}
          </section>
          {!shortcutsTouched && <p className="mt-2 text-center text-[0.75rem] text-ink-3">Hold a quick button to change the drink or size</p>}
        </>
      )}

      <SupplementsRow keys={settings.supplements} done={suppsToday} entries={entries} onAdd={(e, k) => toggleSupplement(e, k, true)} />

      {/* 0139: at most two of these at a time, in pickCards order. */}
      <ReminderAsk show={inFeed("reminderAsk")} canAsk={canAskReminders} onEligible={report.reminderAsk} />
      <TomorrowCard show={inFeed("tomorrow")} userId={userId} wake={clock12(tomorrowWake)} firstCheckpoint={tomorrowCp ? clock12(hhmmToMin(tomorrowCp.time)) : ""} goalMet={todayAtGoal} earlyDays={daysIn < 2} />
      <FirstWeek overview={overview} userId={userId} show={inFeed("firstWeek")} onEligible={report.firstWeek} onLogFirst={() => document.querySelector("[data-tour=quick]")?.scrollIntoView({ behavior: "smooth", block: "center" })} />
      <ChallengeResultCard show={inFeed("challenge")} onEligible={report.challenge} />
      <Link href="/coach" data-tour="coach" className="mt-4 flex items-start gap-3 rounded-[20px] border border-hydro/30 bg-[linear-gradient(135deg,rgba(255,255,255,0.82),rgba(219,234,246,0.78))] p-4 shadow-[0_6px_24px_rgba(58,127,179,0.14)] backdrop-blur-xl active:scale-[0.99]">
        <Moji name={tip?.moji ?? "sparkle"} size={30} />
        <span className="min-w-0 flex-1">
          <span className="caps block text-[0.625rem] text-hydro">Fathom</span>
          <span className="mt-0.5 block text-[0.9375rem] font-semibold">{tip?.title ?? "Questions about your hydration?"}</span>
          <span className="mt-0.5 block text-[0.8125rem] text-ink-2">{tip?.body ?? "Fathom knows your goal, logs and habits."}</span>
          <span className="mt-2 inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-hydro">Ask Fathom <Icon name="chevron" size={14} /></span>
        </span>
      </Link>

      {!native && <InstallPrompt show={inFeed("install")} onEligible={report.install} />}
      {inFeed("creatine") && <CreatineAsk onAnswer={answerCreatine} />}
      {native && <FasterLogCard show={inFeed("fasterLog")} userId={userId} daysIn={daysIn} onEligible={report.fasterLog} />}
      <AchievementUnlock userId={userId} list={achievements} level={level?.level ?? null} />

      <div data-tour="goal"><SmartGoal base={settings.daily_goal_oz} adjustments={overview.today_adjustments ?? []} today={overview.today} onChange={load} /></div>

      <SectionHeader title="Today's plan" />
      <Card className="p-4">
        {noLogsEver ? (<>
          <p className="text-[0.9375rem] font-semibold">Your first day</p>
          <p className="mt-1 text-[0.875rem] text-ink-2">Tap your bottle button above, or tap your Fathom tag. Your plan and pace start with your first drink.</p>
        </>) : (<>
        <p className="text-[0.9375rem] font-medium">{dayOver && s.suggestion ? `Finished ${fmtOz(todayOz)} of ${fmtOz(goal)} oz today.` : s.message}</p>
        {/* 0111: after the window there's a suggestion only when one bottle closes the gap. */}
        {s.suggestion && <p className="mt-1 text-[0.875rem] text-ink-2">{s.suggestion}</p>}
        <ScheduleNote schedule={schedule} />
        <ol className="mt-5 grid grid-cols-4 gap-2">
          {pace.plan.checkpoints.map((c, i) => {
            const met = todayOz >= c.targetOz;
            const missed = !met && cpPassed(c.fraction);
            // Current = the first checkpoint that is neither met nor already behind us (0029).
            const current = !met && !missed && pace.plan.checkpoints.slice(0, i).every((p) => todayOz >= p.targetOz || cpPassed(p.fraction));
            const time = c.label.replace(":00", "");
            return (
              <li key={c.time} className="flex flex-col items-center text-center"
                aria-label={`Checkpoint ${i + 1}, ${fmtOz(c.targetOz)} oz by ${c.label}${met ? ", done" : missed ? ", missed" : ""}`}>
                {met ? (
                  <svg aria-hidden viewBox="0 0 36 36" width={36} height={36}><circle cx="18" cy="18" r="17" fill="var(--good)" /><path d="M11.5 18.5l4.3 4.3 8.7-9.3" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>
                ) : missed ? (
                  <svg aria-hidden viewBox="0 0 36 36" width={36} height={36}><circle cx="18" cy="18" r="17" fill="var(--bad)" /><path d="M12.8 12.8l10.4 10.4M23.2 12.8L12.8 23.2" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" fill="none" /></svg>
                ) : (
                  <span aria-hidden className={`grid h-9 w-9 place-items-center rounded-full border-2 ${current ? "border-hydro text-hydro" : "border-surface-3 text-ink-3"}`}><span className="num text-[14px] font-bold">{i + 1}</span></span>
                )}
                <span aria-hidden className="num mt-2 whitespace-nowrap text-[17px] font-bold leading-none">{fmtOz(c.targetOz)}<small className="text-[11px] font-semibold text-ink-3"> oz</small></span>
                <span aria-hidden className="mt-1 text-[0.6875rem] text-ink-3">{time}</span>
                {missed && <span aria-hidden className="text-[0.6875rem] leading-tight text-ink-3">missed</span>}
              </li>
            );
          })}
        </ol>
        </>)}
      </Card>

      <SectionHeader title="This week" action={<Link href="/trends" className="caps text-[0.6875rem] text-hydro">Trends</Link>} />
      <Link href="/trends" className="block rounded-[20px] border border-line bg-surface px-4 pb-4 pt-4 active:scale-[0.99]"
        aria-label={weekElapsed > 0 ? `This week, ${weekGoalDays} of ${weekElapsed} ${weekElapsed === 1 ? "day" : "days"} on goal. Open Trends` : "This week. Open Trends"}>
        <div className="mb-4 flex items-baseline justify-between gap-3" aria-hidden>
          {weekElapsed > 0 ? (
            <p className="min-w-0"><span className="num text-[20px] font-bold">{weekGoalDays} of {weekElapsed}</span> <span className="text-[0.8125rem] text-ink-3">on goal this week</span></p>
          ) : (
            <p className="num text-[20px] font-bold">{firstWeek ? `Day ${dayOfFirstWeek} of your first week` : "New week"}</p>
          )}
          {todayOz > 0 && !todayAtGoal && <p className="shrink-0 text-[0.8125rem] font-semibold text-hydro">Today {todayPct}%</p>}
        </div>
        <div className="flex h-28 items-end gap-2">
          {calWeek.map((d) => {
            const isToday = d.isToday;
            const empty = d.future || d.before;
            const oz = isToday ? todayOz : empty ? 0 : d.oz;
            const dayGoal = isToday ? goal : (d.goal ?? goal);
            const h = Math.max(4, Math.min(1, oz / dayGoal) * 100);
            return (
              <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="relative w-full flex-1">
                  <div className="absolute inset-x-0 bottom-0 rounded-md transition-all" style={{ height: `${empty ? 4 : h}%`, background: empty ? "rgba(35,38,58,0.08)" : oz >= dayGoal ? "var(--good)" : isToday ? "var(--hydro)" : "rgba(47,211,240,0.35)" }} />
                </div>
                <span className={`caps text-[0.625rem] ${isToday ? "text-ink" : "text-ink-3"}`}>{fmtDay(d.date, { weekday: "narrow" })}</span>
              </div>
            );
          })}
        </div>
        {firstWeek && weekElapsed > 0 && <p className="mt-3 text-[0.75rem] text-ink-3">Day {dayOfFirstWeek} of your first week</p>}
      </Link>

      <SectionHeader title="Activity" action={<span className="caps text-[0.6875rem] text-ink-3">{entries.length} {entries.length === 1 ? "log" : "logs"}</span>} />
      {entries.length === 0 ? (
        <Card className="flex flex-col items-center px-5 py-8 text-center">
          <Moji name="drop" size={44} className="mb-3" />
          <p className="text-[0.9375rem] font-medium">Nothing logged yet today</p>
          <p className="mt-1 text-[0.875rem] text-ink-2">Tap your bottle or use the buttons above.</p>
        </Card>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
          {entries.map((e) => (
            <div key={e.id} className="flex items-center">
              <button type="button" onClick={() => setSelected(e)} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 text-left active:bg-ink/5">
                <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2">
                  {e.source !== "nfc" && (e.drink_type ?? "water") !== "water" ? <Moji name={drinkInfo(e.drink_type).moji} size={24} /> : <Moji name={e.source === "nfc" ? "tap" : "drop"} size={24} />}
                  {entrySupplements(e).slice(0, 1).map((k) => <span key={k} className="absolute -bottom-1 -right-1"><Moji name={supplementInfo(k)!.moji} size={16} /></span>)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium">{e.source === "nfc" ? "Bottle tap" : e.bottle_name === "Coach" ? "Fathom" : e.bottle_name || "Manual log"}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">
                    {fmtTime(e.created_at)}{(() => { const w = entrySupplements(e).map((k) => supplementInfo(k)!.label.toLowerCase()); return w.length ? ` · with ${w.join(" + ")}` : ""; })()}{e.pending ? " · waiting to sync" : ""}
                  </span>
                </span>
                <span className="num pr-4 text-[22px] font-bold">{fmtOz(Number(e.amount_oz), 1)}<span className="ml-0.5 text-[0.8125rem] text-ink-3">oz</span></span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Last week sits under today's plan, this week and activity: today comes first. */}
      <WeeklyRecap today={overview.today} name={profile.display_name} userId={userId} show={!tourOn && !!elig.recap} onEligible={report.recap} />

      <Sheet open={!!selected} onClose={() => setSelected(null)} title="Entry">
        {selected && (
          <div className="space-y-5">
            <div className="flex items-end justify-between rounded-[20px] bg-surface-2 p-5">
              <div>
                <Label>{selected.source === "nfc" ? "Bottle tap" : "Manual"}</Label>
                {selected.source !== "nfc" && (selected.bottle_name || (selected.drink_type ?? "water") !== "water") && (
                  <p className="mt-1 flex items-center gap-1.5 text-[0.9375rem] font-semibold">
                    <Moji name={drinkInfo(selected.drink_type).moji} size={18} />
                    {selected.bottle_name === "Coach" ? "Fathom" : selected.bottle_name || drinkInfo(selected.drink_type).label}
                  </p>
                )}
                <p className="mt-1 text-[0.875rem] text-ink-2">{fmtTime(selected.created_at)}</p>
                {(selected.sugar_g != null || selected.caffeine_mg != null || selected.sodium_mg != null) && (
                  <p className="mt-1 text-[0.8125rem] text-ink-3">
                    {[selected.sugar_g != null && `${fmtOz(Number(selected.sugar_g))} g sugar`, selected.caffeine_mg != null && `${Math.round(Number(selected.caffeine_mg))} mg caffeine`, selected.sodium_mg != null && `${Math.round(Number(selected.sodium_mg))} mg sodium`].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              {!canEditAmount(selected) && <p className="num text-[44px] font-bold leading-none">{fmtOz(Number(selected.amount_oz), 1)}<span className="text-[1.125rem] text-ink-3"> oz</span></p>}
            </div>
            {canEditAmount(selected) && (
              <AmountEditor key={selected.id} entry={selected} onSaved={async (amt) => { const k = amt / Math.max(0.1, Number(selected.amount_oz)); const sc = (v?: number | null) => (v == null ? v : Math.round(Number(v) * k * 10) / 10); setSelected({ ...selected, amount_oz: amt, sugar_g: sc(selected.sugar_g), caffeine_mg: sc(selected.caffeine_mg), sodium_mg: sc(selected.sodium_mg) }); toast("Amount updated"); await load(); }} />
            )}
            {!selected.pending && (settings.supplements.length > 0 || entrySupplements(selected).length > 0) && (
              <div className="rounded-[20px] border border-line bg-surface px-4 py-3.5">
                <p className="text-[0.9375rem] font-medium">Supplements</p>
                <p className="text-[0.8125rem] text-ink-3">Mixed into this drink</p>
                <SupplementChips className="mt-3" keys={[...new Set([...settings.supplements, ...entrySupplements(selected)])]} on={entrySupplements(selected)} onToggle={(k, next) => toggleSupplement(selected, k, next)} />
              </div>
            )}
            <Button variant="danger" size="lg" className="w-full" loading={deleting} onClick={removeSelected}>
              <Icon name="trash" size={18} /> Delete entry
            </Button>
          </div>
        )}
      </Sheet>
      <BottlesSheet open={bottleSheet} onClose={() => setBottleSheet(false)} bottles={bottles} />
      <SupplementsSheet open={suppSheet} onClose={() => setSuppSheet(false)} value={settings.supplements} onSaved={(keys) => setData((d) => (d ? { ...d, settings: { ...d.settings, supplements: keys, takes_creatine: keys.includes("creatine") } } : d))} />
      <ShortcutSheet open={shortcutSheet} onClose={() => setShortcutSheet(false)} list={shortcuts} onSave={(l) => { saveShortcuts(l); setShortcutsTouched(true); try { localStorage.setItem("fathom.shortcuts.customized", "1"); } catch {} }} />
      <StreakSheet open={streakSheet} onClose={() => setStreakSheet(false)} overview={overview} />
    </div>
  );
}

function ScheduleNote({ schedule }: { schedule: Schedule }) {
  const clock = (m: number) => { const n = ((m % 1440) + 1440) % 1440, h = Math.floor(n / 60); return `${h % 12 || 12}:${String(n % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  if (!schedule.source) return (
    <p className="mt-3 text-[0.75rem] leading-snug text-ink-3">
      Your {clock(schedule.wake_minute)} – {clock(schedule.bed_minute)} plan · <Link href="/profile?sheet=goal" className="inline-flex min-h-6 items-center font-semibold text-hydro">Edit</Link>
      {" · "}<Link href="/health" className="inline-flex min-h-6 items-center font-semibold text-hydro">Connect a wearable</Link>
    </p>
  );
  const who = providerName(schedule.source);
  return (
    <p className="mt-3 text-[0.75rem] leading-snug text-ink-3">
      {schedule.tailored
        ? <><span className="font-semibold text-good">{who} connected</span> · {schedule.woke_today ? "up" : "usually up"} at {clock(schedule.wake_minute)}</>
        : <><span className="font-semibold text-good">{who} connected</span> · learning your sleep, using 7 AM – 11 PM for now</>}
    </p>
  );
}

// ---------------------------------------------------------------- Home card budget (0139)
const CARD_KEYS = ["fillIn", "firstSip", "reminderAsk", "firstWeek", "recap", "challenge", "install", "creatine", "fasterLog"] as const;
type CardKey = (typeof CARD_KEYS)[number] | "risk";
type FeedKey = "reminderAsk" | "tomorrow" | "firstWeek" | "recap" | "challenge" | "install" | "creatine" | "fasterLog";
const PROMOS: FeedKey[] = ["install", "creatine", "fasterLog"];
/** One card above the dial and at most two under the quick buttons, by fixed priority; never two promos in a row. The coach card is always there and doesn't count. */
function pickCards(c: { risk: boolean; fillIn: boolean; emptyDay: boolean; firstSip: boolean } & Record<FeedKey, boolean>): { top?: "risk" | "fillIn" | "firstSip"; feed: FeedKey[] } {
  // The fill-in card owns an empty day (it can log the missed drinks); otherwise a streak at risk comes first.
  const top = c.risk && !(c.emptyDay && c.fillIn) ? "risk" : c.fillIn ? "fillIn" : c.firstSip ? "firstSip" : undefined;
  const feed: FeedKey[] = [];
  for (const k of ["reminderAsk", "tomorrow", "firstWeek", "challenge", "install", "creatine", "fasterLog"] as FeedKey[]) {
    if (feed.length === 2) break;
    if (!c[k]) continue;
    if (PROMOS.includes(k) && feed.length && PROMOS.includes(feed[feed.length - 1])) continue;
    feed.push(k);
  }
  return { top, feed };
}

/** Creatine: asked once (from day 4, in the Home feed), then a single compact row. */
function CreatineAsk({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
      <div className="mt-4 flex items-center gap-3 rounded-[20px] border border-line bg-surface p-4">
        <Moji name="scoop" size={28} />
        <p className="min-w-0 flex-1 text-[0.875rem] leading-snug text-ink-2">Take creatine, greens or other supplements? Add them to your water.</p>
        <button type="button" onClick={() => onAnswer(false)} className="h-8 shrink-0 rounded-full px-3 text-[0.8125rem] font-semibold text-ink-3">No</button>
        <button type="button" onClick={() => onAnswer(true)} className="h-8 shrink-0 rounded-full bg-surface-3 px-3.5 text-[0.8125rem] font-semibold">Yes</button>
      </div>
  );
}

/** Today's supplements: one chip each. Tap one to add it to your latest water. Hidden if none are picked. */
function SupplementsRow({ keys, done, entries, onAdd }: { keys: string[]; done: string[]; entries: Entry[]; onAdd: (e: Entry, key: string) => void }) {
  if (!keys.length) return null;
  const target = entries.find((e) => !e.pending && drinkInfo(e.drink_type).group === "water") ?? entries.find((e) => !e.pending);
  const has = (k: string) => done.includes(k) || entries.some((e) => entrySupplements(e).includes(k));
  return (
    <div className="mt-4 rounded-[20px] border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-[0.875rem] font-medium">Supplements</p>
        <p className="text-[0.75rem] text-ink-3">{target ? "Tap to add to your last water" : "Log a drink first"}</p>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {keys.map((k) => { const info = supplementInfo(k); if (!info) return null; const ok = has(k); const onLast = !!target && entrySupplements(target).includes(k); return (
          <button key={k} type="button" disabled={onLast || !target} onClick={() => target && onAdd(target, k)} aria-label={onLast ? `${info.label}, on your last water` : `Add ${info.label} to your last water${ok ? ", logged earlier today" : ""}`}
            className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-semibold transition active:scale-95 disabled:active:scale-100 ${ok ? "bg-good/15 text-good" : "bg-surface-3 text-ink-2 disabled:opacity-50"}`}>
            {ok ? <Icon name="check" size={14} stroke={3} /> : <Moji name={info.moji} size={18} />}{info.label}
          </button>); })}
      </div>
    </div>
  );
}

/** Manual logs from the last 3 days can have their amount changed (bottle taps are fixed). */
function canEditAmount(e: Entry) {
  return !e.pending && e.source === "manual" && Date.now() - new Date(e.created_at).getTime() < 72 * 3600_000;
}

function AmountEditor({ entry, onSaved }: { entry: Entry; onSaved: (amountOz: number) => void | Promise<void> }) {
  const start = Number(entry.volume_oz ?? entry.amount_oz);
  const [v, setV] = useState(String(start));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const n = Math.round(Number(v) * 10) / 10;
  const valid = n > 0 && n <= 128;
  const step = (d: number) => { setV(String(Math.max(1, Math.min(128, Math.round((Number(v) || 0) + d))))); haptic(6); };
  async function save() {
    if (!valid) return setErr("Enter an amount between 0.1 and 128 oz.");
    setBusy(true); setErr("");
    try { const r = await updateEntryAmount(entry.id, n); await onSaved(r.amount_oz); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="rounded-[20px] border border-line bg-surface p-4">
      <Label>Amount</Label>
      <div className="mt-3 flex items-center justify-between gap-3">
        <button type="button" aria-label="Less" onClick={() => step(-1)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface-3 active:scale-95"><Icon name="minus" size={20} /></button>
        <label className="flex items-baseline justify-center gap-1">
          <input type="number" inputMode="decimal" step="0.1" min={0.1} max={128} value={v} onChange={(e) => setV(e.target.value)} aria-label="Ounces"
            className="num w-[120px] bg-transparent text-center text-[44px] font-bold leading-none outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
          <span className="num text-[18px] text-ink-3">oz</span>
        </label>
        <button type="button" aria-label="More" onClick={() => step(1)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface-3 active:scale-95"><Icon name="plus" size={20} /></button>
      </div>
      {err && <div className="mt-3"><Notice>{err}</Notice></div>}
      {valid && n !== start && (
        <Button size="lg" className="mt-4 w-full" loading={busy} onClick={save}>Save {fmtOz(n, 1)} oz</Button>
      )}
    </div>
  );
}

/** Tinted, labelled stat tile for the row under the main ring. */
function StatTile({ color, caption, dial, value, spoken, sub, onClick, label }: { color: string; caption: string; dial: ReactNode; value: ReactNode; spoken: string; sub: string; onClick?: () => void; label?: string }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button" as const, onClick, "aria-label": label ?? `${caption}: ${spoken}, ${sub}` } : { role: "group", "aria-label": `${caption}: ${spoken}, ${sub}` })}
      className={`flex flex-col items-center rounded-[20px] ${onClick ? "transition active:scale-[0.98]" : ""} border px-2 pb-3.5 pt-3 text-center shadow-[0_6px_20px_rgba(35,38,58,0.08)] backdrop-blur-xl`}
      style={{ borderColor: `color-mix(in srgb, ${color} 30%, transparent)`, background: `linear-gradient(180deg, color-mix(in srgb, ${color} 16%, rgba(255,255,255,0.85)), rgba(255,255,255,0.72))` }}>
      {/* 0162 follow-up: 10px captions use the darker -ink shade of the accent; the tint and ring keep the bright one. */}
      <p aria-hidden className="caps text-[0.625rem] font-semibold" style={{ color: color.replace(/^var\(--(hydro|good|warn|bad)\)$/, "var(--$1-ink)") }}>{caption}</p>
      <div aria-hidden className="mt-2">{dial}</div>
      <p aria-hidden className="num mt-2 text-[24px] font-bold leading-none text-ink [&_small]:text-[13px] [&_small]:font-semibold [&_small]:text-ink-2">{value}</p>
      <p aria-hidden className="mt-1.5 text-[0.6875rem] font-medium leading-tight text-ink-2">{sub}</p>
    </Tag>
  );
}

// Hands today's numbers to the iOS Home/Lock Screen widget (0120). Renders nothing; no-op on the web.
function WidgetSync({ todayOz, goal, streak, day, dayDone, bottleOz, next }: { todayOz: number; goal: number; streak: number; day: string; dayDone: boolean; bottleOz: number; next: { oz: number; time: string; label: string } | null }) {
  useEffect(() => {
    let nextAt = 0;
    if (next) { const [h, m] = next.time.split(":").map(Number); const d = new Date(); d.setHours(h, m, 0, 0); nextAt = d.getTime(); }
    updateWidget({ todayOz: Math.round(todayOz), goalOz: Math.round(goal), streak, nextOz: next ? Math.round(next.oz) : 0, nextTime: next?.label ?? "", nextAt, dayDone, day, bottleOz: Math.round(bottleOz) }).catch(() => {});
  }, [todayOz, goal, streak, day, dayDone, bottleOz, next?.oz, next?.time, next?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
