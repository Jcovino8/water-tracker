"use client";

import { fetchBottles, primaryOf } from "@/lib/bottles";

import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { errorText, fetchSettings, fmtOz, logWater } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Button, haptic } from "@/components/ui";

/** One-tap logging target for Home Screen / Shortcuts / long-press: /quick?oz=bottle or /quick?oz=8 */
export default function QuickLog({ searchParams }: { searchParams: Promise<{ oz?: string; done?: string }> }) {
  const { oz, done } = use(searchParams);
  const router = useRouter();
  const ran = useRef(false);
  const [state, setState] = useState<{ kind: "working" } | { kind: "done"; amount: number; queued: boolean } | { kind: "error"; message: string }>({ kind: "working" });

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
        // Replace the URL first so a refresh can't double-log.
        window.history.replaceState(null, "", "/quick?done=1");
        const r = await logWater(amount, { bottleName: amount === bottle ? (p?.name ?? "My bottle") : undefined, via: "shortcut" });
        haptic(20);
        setState({ kind: "done", amount, queued: r.queued });
        setTimeout(() => router.replace("/"), 1400);
      } catch (e) { setState({ kind: "error", message: errorText(e) }); }
    })();
  }, [oz, done, router]);

  return (
    <div className="grid min-h-[70dvh] place-items-center text-center">
      {state.kind === "working" && <div className="h-12 w-12 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" />}
      {state.kind === "done" && (
        <div>
          <Moji name="check" size={88} className="mx-auto" />
          <p className="num mt-5 text-[48px] font-bold leading-none">+{fmtOz(state.amount, 1)} oz</p>
          <p className="mt-2 text-[15px] text-ink-2">{state.queued ? "Saved offline. Will sync soon." : "Logged"}</p>
        </div>
      )}
      {state.kind === "error" && (
        <div>
          <Moji name="hourglass" size={72} className="mx-auto" />
          <p className="mt-4 text-[16px]">{state.message}</p>
          <Button className="mt-6" onClick={() => router.replace("/")}>Open Fathom</Button>
        </div>
      )}
    </div>
  );
}
