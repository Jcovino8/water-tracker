"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { browserSupabase } from "@/lib/supabase-browser";
import { fetchOverview, fmtOz } from "@/lib/tally";
import { Dial } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

type TapState =
  | { kind: "working" }
  | { kind: "logged"; amountOz: number; bottle: string }
  | { kind: "duplicate"; message: string }
  | { kind: "rejected"; title: string; message: string };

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
  const started = useRef(false);
  const [today, setToday] = useState<{ oz: number; goal: number } | null>(null);

  useEffect(() => {
    // React may run effects twice in development; a tap must only submit once.
    if (started.current) return;
    started.current = true;

    // Refreshing the post-tap page: nothing to resubmit.
    if (token === "tapped") {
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
          entry?: { amount_oz?: number; bottle_name?: string };
        };

        if (data.status === "logged") {
          navigator.vibrate?.([20, 40, 20]);
          setState({
            kind: "logged",
            amountOz: Number(data.entry?.amount_oz ?? 0),
            bottle: data.entry?.bottle_name ?? "your bottle",
          });
          return;
        }

        if (data.status === "duplicate") {
          setState({ kind: "duplicate", message: data.message ?? "Already logged." });
          return;
        }

        setState({
          kind: "rejected",
          title: data.status === "not_owner" ? "Not your bottle" : "Tap not logged",
          message: data.message ?? "Something went wrong. Tap the chip again.",
        });
      } catch {
        setState({
          kind: "rejected",
          title: "No connection",
          message: "We couldn't reach Tally. Check your connection and tap again.",
        });
      }
    }

    void logTap();
  }, [token, piccData, cmac]);

  useEffect(() => {
    if (state.kind !== "logged") return;
    fetchOverview(1).then((o) => setToday({ oz: o.today_oz, goal: o.goal_oz })).catch(() => {});
  }, [state.kind]);

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-black px-6 text-ink">
      {state.kind === "logged" && <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(34,224,122,0.18),transparent_65%)]" />}
      <section className="relative w-full max-w-sm text-center">
        {state.kind === "working" && (
          <>
            <div className="mx-auto h-16 w-16 animate-spin rounded-full border-4 border-white/10 border-t-hydro" />
            <p className="caps mt-6 text-[13px] text-ink-2">Logging your refill</p>
          </>
        )}

        {state.kind === "logged" && (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
            <div className="flex justify-center">
              <Dial value={today ? today.oz / today.goal : 0} size={220} stroke={14} color="var(--good)">
                <p className="num text-[64px] font-bold leading-none">+{fmtOz(state.amountOz, 1)}</p>
                <p className="caps mt-1 text-[13px] text-ink-2">oz logged</p>
              </Dial>
            </div>
            <span className="mt-6 flex items-center justify-center gap-2 text-[17px] font-semibold">{today && today.oz >= today.goal ? <Moji name="party" size={24} /> : <Moji name="tap" size={24} />}{state.bottle}</span>
            <p className="mt-1 text-[15px] text-ink-2">
              {today ? (today.oz >= today.goal ? `Goal hit · ${fmtOz(today.oz)} oz today` : `${fmtOz(today.oz)} of ${fmtOz(today.goal)} oz today`) : "\u00a0"}
            </p>
          </motion.div>
        )}

        {state.kind === "duplicate" && (
          <>
            <Moji name="check" size={96} className="mx-auto" />
            <p className="num mt-6 text-[30px] font-bold uppercase tracking-wide">Already counted</p>
            <p className="mt-2 text-[15px] text-ink-2">{state.message}</p>
          </>
        )}

        {state.kind === "rejected" && (
          <>
            <Moji name={state.title === "Not your bottle" ? "lock" : "hourglass"} size={96} className="mx-auto" />
            <p className="num mt-6 text-[30px] font-bold uppercase tracking-wide">{state.title}</p>
            <p className="mt-2 text-[15px] text-ink-2">{state.message}</p>
          </>
        )}

        {state.kind !== "working" && (
          <Link href="/" className="mt-10 flex h-14 items-center justify-center rounded-full bg-white text-[16px] font-semibold text-black active:scale-[0.98]">Open Tally</Link>
        )}
      </section>
    </main>
  );
}
