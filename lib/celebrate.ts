"use client";

// One celebration per log (0111). A log that hits the goal can also level you up and unlock an
// achievement; firing all three at once means none of them lands. Order: goal (dial burst, ~1.3 s),
// then the achievement sheet, then level-up. Same-log events merge into one toast and one haptic.

import { haptic, hapticSuccess, toast, updateToast } from "@/components/ui";

/** Events closer together than this belong to the same log. */
const SAME_LOG_MS = 2500;
/** The dial burst, which the achievement sheet waits for. */
const GOAL_MS = 1300;
/** Level-up waits this long so an achievement sheet from the same log can claim the moment. */
const LEVEL_DEFER_MS = 700;

let goal: { at: number; toast: number } | null = null;
let sheetAt = 0;
let hapticAt = 0;

const recent = (t: number) => Date.now() - t < SAME_LOG_MS;

// 0192: the tour's log step can produce a first log. Sheets and level toasts wait until the tour closes (finish or skip),
// so nothing lands on top of it. The goal toast is not held: it carries the log's Undo (0137), which must stay reachable.
let tourOpen = false;
let held: (() => void)[] = [];
if (typeof window !== "undefined") {
  window.addEventListener("tally:tour-open", (e) => {
    tourOpen = !!(e as CustomEvent<boolean>).detail;
    if (tourOpen || !held.length) return;
    const q = held; held = [];
    q.forEach((f, k) => setTimeout(f, 500 + k * 800));
  });
}
/** Runs `f` now, or after the tour closes. Returns a cancel. */
function afterTour(f: () => void): () => void {
  if (!tourOpen) { f(); return () => {}; }
  held.push(f);
  return () => { held = held.filter((x) => x !== f); };
}
function successOnce() {
  if (recent(hapticAt)) return;
  hapticAt = Date.now();
  hapticSuccess();
}

/** Goal reached for the first time today. */
export function celebrateGoal(streak: number, undo?: () => void, onGone?: () => void) {
  successOnce();
  // The log that crossed the goal keeps its Undo on the merged goal toast (0137); onGone fires when that Undo is gone (0144).
  const action = undo ? { label: "Undo", ariaLabel: "Undo log", onPress: undo } : undefined;
  if (!action) onGone?.();
  goal = { at: Date.now(), toast: toast(streak >= 2 ? `Goal hit · ${streak}-day streak` : "Goal hit · streak started", { action, onGone: action ? onGone : undefined }) };
}

/** New achievement(s). `open` shows the sheet; it runs after the goal burst if one is playing.
 *  Returns a cancel function for unmount, so a quick navigation doesn't drop the sheet (0124). */
export function celebrateAchievement(open: () => void): () => void {
  sheetAt = Date.now();
  let cancelHeld = () => {};
  let inner: ReturnType<typeof setTimeout> | undefined;
  // Child effects run before the page's goal effect in the same commit, so look for the goal a beat later.
  const outer = setTimeout(() => {
    const wait = goal && recent(goal.at) ? Math.max(0, goal.at + GOAL_MS - Date.now()) : 0;
    inner = setTimeout(() => { cancelHeld = afterTour(() => { open(); successOnce(); }); }, wait);
  }, 50);
  return () => { clearTimeout(outer); if (inner) clearTimeout(inner); cancelHeld(); };
}

/** Crossed into a new level. Skipped when the achievement sheet (which shows the level) opens. */
export function celebrateLevel(level: number, title: string) {
  setTimeout(() => {
    if (recent(sheetAt)) return;
    if (goal && recent(goal.at) && updateToast(goal.toast, `Goal hit · Level ${level} reached`)) return;
    afterTour(() => { toast(`You reached Level ${level} · ${title}`); successOnce(); });
  }, LEVEL_DEFER_MS);
}

/** A streak freeze was earned (0157). Queued behind a goal toast or achievement sheet from the same log. */
export function celebrateFreezeEarned() {
  setTimeout(() => {
    toast("You earned a streak freeze. It covers a missed day for you.");
    haptic(12);
  }, LEVEL_DEFER_MS + 100);
}
