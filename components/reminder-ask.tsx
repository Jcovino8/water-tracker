"use client";

// Reminder ask after the first win (0170). Coach reminders are optional (App Review 5.1.2(i)); this card only
// asks at a good moment, and an iOS denial can't be undone in-app, so it never re-asks once permission is decided.

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { putView, readView } from "@/lib/view-cache";
import { track } from "@/lib/analytics";
import { enableReminders, pushSupport } from "@/lib/coach";
import { isNative } from "@/lib/native";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { errorText } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Icon, toast } from "@/components/ui";

const KEY = "fathom_reminder_ask_dismissed"; // ms of the last Not now
const COUNT_KEY = "fathom_reminder_ask_count"; // Not now count; 2 means never again
const NEVER_KEY = "fathom_reminder_ask_never"; // permission came back denied on this device
const SNOOZE_MS = 3 * 864e5;

/** "default" when we may still ask on this device; anything else hides the card. */
async function permissionState(): Promise<"ask" | "decided" | "unavailable"> {
  if (isNative()) {
    try {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      const p = await PushNotifications.checkPermissions();
      return p.receive === "prompt" || p.receive === "prompt-with-rationale" ? "ask" : "decided";
    } catch { return "unavailable"; }
  }
  if (pushSupport() !== "supported") return "unavailable"; // needs-install belongs to the Install card
  return Notification.permission === "default" ? "ask" : "decided";
}

/** Only an actual denial closes the card for good; a granted permission with a failed save or subscribe shows the error. */
async function permissionDenied(): Promise<boolean> {
  try {
    if (isNative()) {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      return (await PushNotifications.checkPermissions()).receive === "denied";
    }
    return typeof Notification !== "undefined" && Notification.permission === "denied";
  } catch { return false; }
}

function snoozed() {
  try {
    if (localStorage.getItem(NEVER_KEY)) return true;
    if (Number(localStorage.getItem(COUNT_KEY) || 0) >= 2) return true;
    return Date.now() - Number(localStorage.getItem(KEY) || 0) < SNOOZE_MS;
  } catch { return true; }
}

/** Reminders already on for the account (another device, or the checklist's source of truth): don't ask here. */
async function remindersOnForAccount(): Promise<boolean> {
  try {
    const { data: s } = await sb.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return true;
    const { count, error } = await sb.from("coach_settings").select("user_id", { count: "exact", head: true }).eq("user_id", uid).eq("enabled", true);
    return !error && (count ?? 0) > 0;
  } catch { return true; } // fail closed: no ask when unsure
}
/** Lets the first-week checklist tick its reminders row right away. */
export const REMINDERS_CHANGED = "fathom:reminders-changed";

/** Wait for a goal burst, achievement or level sheet to finish before showing (they render as dialogs or the burst). */
function useQuietMoment(active: boolean) {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!active) return;
    let calm = 0;
    const id = setInterval(() => {
      const busy = !!document.querySelector("[role=dialog], [aria-modal=true], [data-celebrating]");
      calm = busy ? 0 : calm + 1;
      if (calm >= 3) { setQuiet(true); clearInterval(id); } // ~1.5 s with nothing on screen
    }, 500);
    return () => clearInterval(id);
  }, [active]);
  return quiet;
}

export function ReminderAsk({ show, canAsk, onEligible }: { show: boolean; canAsk: boolean; onEligible: (v: boolean) => void }) {
  const reduceMotion = useReducedMotion();
  const [eligible, setEligible] = useState(() => !!readView<boolean>("home.reminderAsk") && !snoozed());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!canAsk || snoozed()) { const t = setTimeout(() => setEligible(false), 0); return () => clearTimeout(t); }
    let alive = true;
    Promise.all([permissionState(), remindersOnForAccount()]).then(([s, on]) => { if (alive) setEligible(s === "ask" && !on); });
    return () => { alive = false; };
  }, [canAsk]);
  useEffect(() => { putView("home.reminderAsk", eligible && !gone); onEligible(eligible && !gone); }, [eligible, gone, onEligible]);
  const quiet = useQuietMoment(show && eligible && !gone);

  function notNow() {
    try {
      localStorage.setItem(KEY, String(Date.now()));
      localStorage.setItem(COUNT_KEY, String(Number(localStorage.getItem(COUNT_KEY) || 0) + 1));
    } catch { /* storage disabled */ }
    track("reminder_ask", { choice: "not_now" });
    setGone(true);
  }
  async function turnOn() {
    // Called straight from the tap: iOS only shows the permission prompt for a user gesture.
    setBusy(true); setErr("");
    try {
      await enableReminders();
      track("reminder_ask", { choice: "on" });
      setGone(true);
      toast("Reminders on");
      window.dispatchEvent(new Event(REMINDERS_CHANGED));
    } catch (e) {
      if (await permissionDenied()) {
        // Denied: close quietly and never ask again here.
        try { localStorage.setItem(NEVER_KEY, "1"); } catch { /* storage disabled */ }
        track("reminder_ask", { choice: "denied" });
        setGone(true);
      } else {
        track("reminder_ask", { choice: "error" });
        setErr(errorText(e));
      }
    } finally { setBusy(false); }
  }

  const visible = show && eligible && !gone && quiet;
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div key="reminder-ask" className="overflow-hidden"
          initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1, height: "auto" }}
          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }}>
          <section aria-label="Reminders" className="relative mt-4 rounded-[20px] border border-line bg-surface p-4">
            <button type="button" onClick={notNow} aria-label="Dismiss" className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-ink-3"><Icon name="close" size={16} /></button>
            <div className="flex items-start gap-3 pr-6">
              <Moji name="sparkle" size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-[0.9375rem] font-semibold leading-snug">Want a nudge if you fall behind?</p>
                {err
                  ? <p role="alert" className="mt-0.5 text-[0.8125rem] text-bad">Couldn&apos;t turn on reminders. Try again, or turn them on in Fathom › Reminders.</p>
                  : <p className="mt-0.5 text-[0.8125rem] text-ink-2">Fathom pings when you&apos;re behind pace or your streak is at risk. Never in your quiet hours, and you can change it anytime.</p>}
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" onClick={turnOn} disabled={busy}
                    className="h-10 shrink-0 whitespace-nowrap rounded-full bg-hydro px-4 text-[0.875rem] font-semibold text-white transition active:scale-[0.98] disabled:opacity-70">
                    {busy ? "Turning on…" : "Turn on reminders"}
                  </button>
                  {!busy && <button type="button" onClick={notNow} className="h-10 shrink-0 whitespace-nowrap px-3 text-[0.875rem] font-semibold text-ink-3">Not now</button>}
                </div>
              </div>
            </div>
          </section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
