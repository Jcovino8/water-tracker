"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moji } from "@/components/tallymoji";
import { haptic, Notice } from "@/components/ui";
import { holdTour } from "@/components/app-tour";
import { track } from "@/lib/analytics";
import { fmtOz, logWater } from "@/lib/tally";

const KEY = "fathom:firstsip:dismissed";
const GLASS_OZ = 8;

/** Day-1 "Had anything to drink yet today?" (0138). Shown above the dial when the account has never logged, is under a
 *  day old and the day is an hour in. One tap backfills one drink at the midpoint between wake and now. Holds the tour. */
export function FirstSipCard({ eligible, wakeMinute, bottleOz, onLogged, onVisible, show = true }: { eligible: boolean; wakeMinute: number; bottleOz: number; onLogged: () => Promise<void> | void; onVisible?: (v: boolean) => void; show?: boolean }) {
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [refreshed, setRefreshed] = useState(false);

  useEffect(() => {
    let d = false;
    try { d = !!localStorage.getItem(KEY); } catch { /* storage disabled: show it */ }
    const t = setTimeout(() => setDismissed(d), 0);
    return () => clearTimeout(t);
  }, []);

  const visible = dismissed === false && (eligible || done != null);
  const shown = visible && show;
  useEffect(() => { onVisible?.(visible); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    holdTour(shown);
    return () => holdTour(false);
  }, [shown]);
  useEffect(() => {
    // Hide (and release the tour) only once Today has reloaded, so a First Sip achievement can claim the tour hold first.
    if (done == null || !refreshed) return;
    const t = setTimeout(() => setDismissed(true), 2000);
    return () => clearTimeout(t);
  }, [done, refreshed]);

  if (!shown) return null;

  const close = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } };

  async function add(oz: number, choice: "glass" | "bottle") {
    setBusy(oz); setError(false);
    const now = new Date();
    const wake = new Date(now); wake.setHours(Math.floor(wakeMinute / 60), wakeMinute % 60, 0, 0);
    const at = wake < now ? new Date((wake.getTime() + now.getTime()) / 2) : now;
    try {
      const r = await logWater(oz, { bottleName: "Earlier today", at, recent: false });
      close();
      haptic(12);
      track("first_sip_prompt", { choice, oz });
      setDone(r.queued ? "Added. Your plan's updated · saved offline" : "Added. Your plan's updated.");
      await Promise.resolve(onLogged()).catch(() => {});
      setRefreshed(true);
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  }

  function notYet() {
    close();
    track("first_sip_prompt", { choice: "not_yet" });
    setDismissed(true);
  }

  const chip = "flex min-h-11 items-center justify-center rounded-full border border-line bg-surface-2 px-3.5 text-[0.8125rem] font-semibold text-ink transition active:scale-[0.97] disabled:opacity-50";
  return (
    <section aria-label="First drink" className="mt-4 rounded-[20px] border border-hydro/30 bg-[linear-gradient(135deg,rgba(255,255,255,0.86),rgba(219,234,246,0.8))] p-4 shadow-[0_6px_24px_rgba(58,127,179,0.14)] backdrop-blur-xl">
      {done ? (
        <p role="status" className="flex items-center gap-2 text-[0.9375rem] font-semibold"><Moji name="check" size={22} />{done}</p>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <Moji name="drop" size={30} className="shrink-0" />
            <div className="min-w-0">
              <p className="text-[0.9375rem] font-semibold">Had anything to drink yet today?</p>
              <p className="mt-0.5 text-[0.8125rem] text-ink-2">Add it now so today&apos;s plan starts from where you are.</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={chip} disabled={busy != null} onClick={notYet}>Not yet</button>
            <button type="button" className={chip} disabled={busy != null} onClick={() => add(GLASS_OZ, "glass")}>{busy === GLASS_OZ ? "Adding…" : `A glass · ${GLASS_OZ} oz`}</button>
            {bottleOz > 0 && bottleOz !== GLASS_OZ && (
              <button type="button" className={chip} disabled={busy != null} onClick={() => add(bottleOz, "bottle")}>{busy === bottleOz ? "Adding…" : `My bottle · ${fmtOz(bottleOz)} oz`}</button>
            )}
            <Link href="/manual-log?when=earlier" className={chip} onClick={() => track("first_sip_prompt", { choice: "more" })}>More…</Link>
          </div>
          {error && <div className="mt-3"><Notice>Couldn&apos;t add that. Try again.</Notice></div>}
        </>
      )}
    </section>
  );
}
