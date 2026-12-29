"use client";

import { fetchBottles, primaryOf } from "@/lib/bottles";

import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { errorText, fetchSettings, fmtOz, holdHealthMirror, logWater, releaseHealthMirror, undoEntry } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Button, haptic } from "@/components/ui";
import { isStandalone } from "@/components/install-prompt";
import { consumeUntrustedNav, isNative } from "@/lib/native";

/** Launched from the installed app (Home Screen shortcut, native app) or from inside Fathom. Anything else, including a link on
 *  another site (with or without a referrer), has to be confirmed so a cross-site link can't log drinks for you (0065). */
function trustedLaunch() {
  // In the native app a fathom:// or Universal Link can open any page, so a deep link always gets the confirm (0108).
  if (consumeUntrustedNav()) return false;
  if (isNative() || isStandalone()) return true;
  try { return !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { return false; }
}

/** One-tap logging target for Home Screen / Shortcuts / long-press: /quick?oz=bottle or /quick?oz=8 */
export default function QuickLog({ searchParams }: { searchParams: Promise<{ oz?: string; done?: string }> }) {
  const { oz, done } = use(searchParams);
  const router = useRouter();
  const ran = useRef(false);
  const redirect = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function undo(id: string) {
    clearTimeout(redirect.current);
    haptic(8);
    setState((st) => (st.kind === "done" ? { ...st, undo: "busy" } : st));
    let ok = true;
    try { await undoEntry(id); } catch { ok = false; releaseHealthMirror(id); }
    setState((st) => (st.kind === "done" ? { ...st, undo: ok ? "done" : "failed" } : st));
    redirect.current = setTimeout(() => router.replace("/"), ok ? 900 : 2500);
  }
  const [state, setState] = useState<{ kind: "working" } | { kind: "confirm"; amount: number; bottleName?: string } | { kind: "done"; amount: number; queued: boolean; id: string; undo?: "busy" | "done" | "failed" } | { kind: "error"; message: string }>({ kind: "working" });

  async function commit(amount: number, bottleName?: string) {
    setState({ kind: "working" });
    try {
      // Replace the URL first so a refresh can't double-log.
      window.history.replaceState(null, "", "/quick?done=1");
      const r = await logWater(amount, { bottleName, via: "shortcut", recent: false });
      holdHealthMirror(r.id); // Health waits until Undo is gone (0144)
      haptic(20);
      setState({ kind: "done", amount, queued: r.queued, id: r.id });
      // Long enough to reach Undo (0137); a hidden screen (Siri, background) goes home sooner.
      redirect.current = setTimeout(() => router.replace("/"), document.visibilityState === "visible" ? 4000 : 1400);
    } catch (e) { setState({ kind: "error", message: errorText(e) }); }
  }

  // Leaving this page (the redirect home, or the app closing) ends the Undo chance, so Health may get the log.
  const doneId = state.kind === "done" ? state.id : undefined;
  useEffect(() => {
    if (!doneId) return;
    const close = () => releaseHealthMirror(doneId);
    window.addEventListener("pagehide", close);
    return () => { window.removeEventListener("pagehide", close); close(); };
  }, [doneId]);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    // Already logged (refresh or back after a quick log): just go home instead of logging again.
    if (done) { router.replace("/"); return; }
    (async () => {
      try {
        const s = await fetchSettings().catch(() => null);
        const p = primaryOf(await fetchBottles().catch(() => []));
        const bottle = p?.size_oz ?? s?.bottle_size_oz ?? 25;
        const amount = oz === "bottle" || !oz ? bottle : Number(oz);
        if (!(amount > 0 && amount <= 128)) throw new Error("That amount doesn't look right.");
        const bottleName = amount === bottle ? (p?.name ?? "My bottle") : undefined;
        if (!trustedLaunch()) { setState({ kind: "confirm", amount, bottleName }); return; }
        await commit(amount, bottleName);
      } catch (e) { setState({ kind: "error", message: errorText(e) }); }
    })();
    // commit is stable enough for a run-once effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oz, done, router]);

  return (
    <div className="grid min-h-[70dvh] place-items-center text-center">
      {state.kind === "working" && <div className="h-12 w-12 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" />}
      {state.kind === "confirm" && (
        <div>
          <Moji name="drop" size={72} className="mx-auto" />
          <p className="num mt-5 text-[40px] font-bold leading-none">{fmtOz(state.amount, 1)} oz</p>
          <p className="mt-2 text-[0.9375rem] text-ink-2">Log this drink?</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button variant="secondary" onClick={() => router.replace("/")}>Cancel</Button>
            <Button onClick={() => commit(state.amount, state.bottleName)}>Log {fmtOz(state.amount, 1)} oz</Button>
          </div>
        </div>
      )}
      {state.kind === "done" && (
        <div>
          <Moji name="check" size={88} className="mx-auto" />
          <p className="num mt-5 text-[48px] font-bold leading-none">+{fmtOz(state.amount, 1)} oz</p>
          <p className="mt-2 text-[0.9375rem] text-ink-2">
            {state.undo === "done" ? "Removed" : state.undo === "failed" ? "Couldn't undo. Delete it from Activity." : state.queued ? "Saved offline. Will sync soon." : "Logged"}
          </p>
          {state.undo !== "done" && state.undo !== "failed" && (
            <Button variant="secondary" className="mt-6" aria-label="Undo log" loading={state.undo === "busy"} onClick={() => undo(state.id)}>Undo</Button>
          )}
        </div>
      )}
      {state.kind === "error" && (
        <div>
          <Moji name="hourglass" size={72} className="mx-auto" />
          <p className="mt-4 text-[1rem]">{state.message}</p>
          <Button className="mt-6" onClick={() => router.replace("/")}>Open Fathom</Button>
        </div>
      )}
    </div>
  );
}
