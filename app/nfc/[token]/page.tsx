"use client";

import { track } from "@/lib/analytics";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { browserSupabase } from "@/lib/supabase-browser";
import { DEFAULT_SCHEDULE, fetchCreatineStatus, fetchOverview, fetchSchedule, fetchSettings, fmtOz, holdHealthMirror, mirrorToHealthLater, releaseHealthMirror, setEntryCreatine, setEntryElectrolytes, undoEntry } from "@/lib/tally";
import { haptic } from "@/lib/feedback";
import { Dial } from "@/components/ui";
import { Moji } from "@/components/tallymoji";
import { buildHydrationPlan } from "@/lib/hydrationPlan";

const hhmm = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((m % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;
/** One line of context under the totals (0178): the streak on the tap that secures the day, else Home's next checkpoint. */
type TapContext = { kind: "streak"; streak: number } | { kind: "next"; oz: number; label: string } | null;

type TapState =
  | { kind: "working" }
  | { kind: "logged"; amountOz: number; bottle: string; entryId: string | null }
  | { kind: "duplicate"; message: string }
  | { kind: "rejected"; title: string; message: string; pair?: boolean };

export default function NfcTapPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = use(params);
  const query = use(searchParams);
  const piccData = typeof query.picc_data === "string" ? query.picc_data : undefined;
  const cmac = typeof query.cmac === "string" ? query.cmac : undefined;

  const [state, setState] = useState<TapState>({ kind: "working" });
  const [undo, setUndo] = useState<"idle" | "busy" | "done" | "failed" | "closed">("idle");

  // A pocket tap or the wrong bottle: take it back right here (0137).
  async function undoTap(entryId: string) {
    setUndo("busy");
    haptic(8);
    try { await undoEntry(entryId); setUndo("done"); } catch { setUndo("failed"); releaseHealthMirror(entryId); return; }
    fetchOverview(1).then((o) => setToday({ oz: o.today_oz, goal: o.today_goal_oz ?? o.goal_oz })).catch(() => {});
  }
  // Undo stays only while this page is in front: leaving it (app switch, lock, navigation) makes the tap final,
  // and only then is it mirrored to Apple Health, which has no delete (0144 reopen).
  const heldId = state.kind === "logged" ? state.entryId : undefined;
  useEffect(() => {
    if (!heldId) return;
    const close = () => { setUndo((u) => (u === "idle" ? "closed" : u)); releaseHealthMirror(heldId); };
    const onVis = () => { if (document.visibilityState === "hidden") close(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", close);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", close); releaseHealthMirror(heldId); };
  }, [heldId]);
  const started = useRef(false);
  const [electrolytes, setElectrolytes] = useState(false);
  const [savingLytes, setSavingLytes] = useState(false);

  async function toggleLytes(entryId: string) {
    const next = !electrolytes;
    setElectrolytes(next);
    setSavingLytes(true);
    haptic(next ? [12, 40, 12] : 8);
    try { await setEntryElectrolytes(entryId, next); }
    catch { setElectrolytes(!next); }
    finally { setSavingLytes(false); }
  }
  const [today, setToday] = useState<{ oz: number; goal: number } | null>(null);
  const [context, setContext] = useState<TapContext>(null);
  const reduceMotion = useReducedMotion();
  // Creatine: only offered to people who said they take it and haven't logged it today.
  const [creatineOffer, setCreatineOffer] = useState(false);
  const [creatine, setCreatine] = useState(false);
  useEffect(() => {
    if (state.kind !== "logged") return;
    fetchSettings().then(async (s) => {
      if (!s.takes_creatine) return;
      const st = await fetchCreatineStatus();
      if (st && !st.today) setCreatineOffer(true);
    }).catch(() => {});
  }, [state.kind]);
  async function toggleCreatine(entryId: string) {
    const next = !creatine;
    setCreatine(next);
    haptic(next ? [12, 40, 12] : 8);
    try { await setEntryCreatine(entryId, next); } catch { setCreatine(!next); }
  }

  useEffect(() => {
    // React may run effects twice in development; a tap must only submit once.
    if (started.current) return;
    started.current = true;

    // Refreshing the post-tap page: nothing to resubmit.
    // Back button after a tap: the router restores the original token, but the address bar was already
    // rewritten to /nfc/tapped. Treat that the same as a refresh so an old tap is never resubmitted.
    if (token === "tapped" || window.location.pathname === "/nfc/tapped") {
      window.location.replace("/");
      return;
    }

    async function logTap() {
      const {
        data: { session },
      } = await browserSupabase.auth.getSession();

      if (!session) {
        // Come straight back here after signing in. Nothing is logged until
        // the signed-in user is verified as this bottle's owner.
        const next = `/nfc/${token}${window.location.search}`;
        window.location.replace(`/login?next=${encodeURIComponent(next)}`);
        return;
      }

      // Drop the tag secret from the address bar and history so a refresh,
      // back button, or shared screenshot can't re-submit this tap.
      window.history.replaceState(null, "", "/nfc/tapped");

      try {
        const response = await fetch("/api/nfc/tap", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ token, picc_data: piccData, cmac }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
          entry?: { id?: string; amount_oz?: number; bottle_name?: string };
        };

        if (data.status === "logged") {
          track("water_logged", { via: "tap", oz: Number(data.entry?.amount_oz ?? 0), drink: "water" });
          if (data.entry?.id) holdHealthMirror(data.entry.id); // released once Undo leaves the screen
          mirrorToHealthLater(Number(data.entry?.amount_oz ?? 0), undefined, data.entry?.id ?? null); // after the Undo chance (0144)
          navigator.vibrate?.([20, 40, 20]);
          setState({
            kind: "logged",
            amountOz: Number(data.entry?.amount_oz ?? 0),
            bottle: data.entry?.bottle_name ?? "your bottle",
            entryId: data.entry?.id ?? null,
          });
          return;
        }

        if (data.status === "duplicate") {
          setState({ kind: "duplicate", message: data.message ?? "Already logged." });
          return;
        }

        const unrecognized = data.status === "bad_request" || data.status === "unknown_tag";
        setState({
          kind: "rejected",
          title: data.status === "not_owner" ? "Not your bottle" : unrecognized ? "Tag not recognized" : "Tap not logged",
          message: unrecognized
            ? "This link isn't a Fathom tag we know. If it's your bottle, pair it again in Profile › Fathom tag."
            : data.message ?? "Something went wrong. Tap the chip again.",
          pair: unrecognized || data.status === "inactive",
        });
      } catch {
        setState({
          kind: "rejected",
          title: "No connection",
          message: "We couldn't reach Fathom. Check your connection and tap again.",
        });
      }
    }

    void logTap();
  }, [token, piccData, cmac]);

  const loggedOz = state.kind === "logged" ? state.amountOz : 0;
  useEffect(() => {
    if (state.kind !== "logged") return;
    let alive = true;
    Promise.all([fetchOverview(1), fetchSchedule().catch(() => DEFAULT_SCHEDULE)]).then(([o, sched]) => {
      if (!alive) return;
      const goal = o.today_goal_oz ?? o.goal_oz;
      setToday({ oz: o.today_oz, goal });
      if (o.today_oz >= goal) {
        // Only the tap that crosses the goal gets the chip; later taps on a goal-met day keep the plain line.
        setContext(o.today_oz - loggedOz < goal ? { kind: "streak", streak: o.current_streak ?? 0 } : null);
        return;
      }
      // Same plan and "next" rule as Home's dial: the first future checkpoint still ahead of today's total.
      const plan = buildHydrationPlan({ dailyGoalOz: goal, wakeTime: hhmm(sched.wake_minute), sleepTime: hhmm(sched.bed_minute) });
      const d = new Date(), now = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const next = plan.checkpoints.find((c) => c.time > now && o.today_oz < c.targetOz);
      setContext(next ? { kind: "next", oz: next.targetOz, label: next.label } : null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [state.kind, loggedOz]);

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6 text-ink">
      {state.kind === "logged" && undo !== "done" && <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(34,224,122,0.18),transparent_65%)]" />}
      <section className="relative w-full max-w-sm text-center">
        {state.kind === "working" && (
          <>
            <div className="mx-auto h-16 w-16 animate-spin rounded-full border-4 border-ink/10 border-t-hydro" />
            <p className="caps mt-6 text-[0.8125rem] text-ink-2">Logging your refill</p>
          </>
        )}

        {state.kind === "logged" && (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
            <div className="flex justify-center" role="img"
              aria-label={undo === "done" ? "Log undone." : `Logged ${fmtOz(state.amountOz, 1)} ounces.${today ? ` ${fmtOz(today.oz)} of ${fmtOz(today.goal)} ounces today.` : ""}${context?.kind === "streak" && context.streak > 0 ? ` Streak safe, ${context.streak} ${context.streak === 1 ? "day" : "days"}.` : ""}`}>
              {/* After Undo the overview is re-read, so today.oz already excludes this tap (0137). */}
              <Dial value={today ? today.oz / today.goal : 0} size={220} stroke={14} color={undo === "done" ? "var(--hydro)" : "var(--good)"}>
                {undo === "done"
                  ? <p className="num text-[44px] font-bold uppercase leading-none">Undone</p>
                  : <><p className="num text-[64px] font-bold leading-none">+{fmtOz(state.amountOz, 1)}</p><p className="caps mt-1 text-[0.8125rem] text-ink-2">oz logged</p></>}
              </Dial>
            </div>
            <span className="mt-6 flex items-center justify-center gap-2 text-[1.0625rem] font-semibold">{undo === "done" ? <Moji name="check" size={24} /> : today && today.oz >= today.goal ? <Moji name="party" size={24} /> : <Moji name="tap" size={24} />}{state.bottle}</span>
            <p className="mt-1 text-[0.9375rem] text-ink-2">
              {undo === "done" ? `Removed${today ? ` · ${fmtOz(today.oz)} of ${fmtOz(today.goal)} oz today` : ""}` : undo === "failed" ? "Couldn't undo. Delete it from Activity." : today ? (today.oz >= today.goal ? `Goal hit · ${fmtOz(today.oz)} oz today` : `${fmtOz(today.oz)} of ${fmtOz(today.goal)} oz today`) : "\u00a0"}
            </p>
            {/* Reserved so the buttons don't jump when the context arrives. */}
            <div className="mt-2 flex min-h-9 items-center justify-center">
              {undo !== "done" && undo !== "failed" && context?.kind === "streak" && (
                <motion.span initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 20 }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-good/12 px-3 text-[0.875rem] font-semibold text-good">
                  <Moji name="flame" size={20} />
                  {context.streak > 0 ? `Streak safe · ${context.streak} ${context.streak === 1 ? "day" : "days"}` : "Goal hit today"}
                </motion.span>
              )}
              {undo !== "done" && undo !== "failed" && context?.kind === "next" && (
                <p className="text-[0.875rem] text-ink-3">Next: {fmtOz(context.oz)} oz by <span className="whitespace-nowrap">{context.label}</span></p>
              )}
            </div>
            {state.entryId && undo !== "done" && (
              <button type="button" disabled={savingLytes} onClick={() => toggleLytes(state.entryId!)} aria-pressed={electrolytes}
                className={`mx-auto mt-4 flex h-12 items-center gap-2.5 rounded-full border px-5 text-[0.9375rem] font-semibold transition active:scale-[0.97] ${electrolytes ? "border-warn/40 bg-warn/12 text-warn" : "border-line bg-surface-2 text-ink"}`}>
                <Moji name="bolt" size={22} />
                {electrolytes ? "Electrolytes added · Undo" : "Had electrolytes in it?"}
              </button>
            )}
            {state.entryId && creatineOffer && undo !== "done" && (
              <button type="button" onClick={() => toggleCreatine(state.entryId!)} aria-pressed={creatine}
                className={`mx-auto mt-3 flex h-11 items-center gap-2 rounded-full border px-4 text-[0.875rem] font-semibold transition active:scale-[0.97] ${creatine ? "border-good/50 bg-good/15 text-good" : "border-line text-ink-2"}`}>
                <Moji name="scoop" size={20} />
                {creatine ? "Creatine logged · Undo" : "Creatine in this one?"}
              </button>
            )}
            {state.entryId && (undo === "idle" || undo === "busy") && (
              <button type="button" aria-label="Undo log" disabled={undo === "busy"} onClick={() => undoTap(state.entryId!)}
                className="mx-auto mt-3 flex min-h-11 items-center rounded-full border border-line bg-surface-2 px-5 text-[0.9375rem] font-semibold text-ink active:scale-[0.97] disabled:opacity-50">
                {undo === "busy" ? "Undoing…" : "Undo"}
              </button>
            )}
          </motion.div>
        )}

        {state.kind === "duplicate" && (
          <>
            <Moji name="check" size={96} className="mx-auto" />
            <p className="num mt-6 text-[30px] font-bold uppercase tracking-wide">Already counted</p>
            <p className="mt-2 text-[0.9375rem] text-ink-2">{state.message}</p>
          </>
        )}

        {state.kind === "rejected" && (
          <>
            <Moji name={state.title === "Not your bottle" ? "lock" : "hourglass"} size={96} className="mx-auto" />
            <p className="num mt-6 text-[30px] font-bold uppercase tracking-wide">{state.title}</p>
            <p className="mt-2 text-[0.9375rem] text-ink-2">{state.message}</p>
          </>
        )}

        {state.kind === "rejected" && state.pair && (
          <Link href="/pair-chip" className="mt-10 flex h-14 items-center justify-center rounded-full border border-line bg-surface-2 text-[1rem] font-semibold text-ink active:scale-[0.98]">Pair a tag</Link>
        )}
        {state.kind !== "working" && (
          <Link href="/" className={`${state.kind === "rejected" && state.pair ? "mt-3" : "mt-10"} flex h-14 items-center justify-center rounded-full bg-ink text-[1rem] font-semibold text-white active:scale-[0.98]`}>Open Fathom</Link>
        )}
      </section>
    </main>
  );
}
