"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";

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

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#05070a] px-6 text-white">
      <section className="w-full max-w-sm text-center">
        {state.kind === "working" && (
          <>
            <div className="mx-auto h-16 w-16 animate-spin rounded-full border-4 border-cyan-300/20 border-t-cyan-300" />
            <p className="mt-6 text-lg text-white/70">Logging your refill...</p>
          </>
        )}

        {state.kind === "logged" && (
          <>
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-400 text-5xl font-black text-[#04131a] shadow-[0_0_60px_rgba(110,231,183,0.5)]">
              ✓
            </div>
            <p className="mt-6 text-5xl font-extrabold tracking-tight">+{state.amountOz} oz</p>
            <p className="mt-2 text-white/60">Logged from {state.bottle}</p>
          </>
        )}

        {state.kind === "duplicate" && (
          <>
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-cyan-300/20 text-4xl text-cyan-200">
              ✓
            </div>
            <p className="mt-6 text-2xl font-bold">Already counted</p>
            <p className="mt-2 text-white/60">{state.message}</p>
          </>
        )}

        {state.kind === "rejected" && (
          <>
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-rose-500/20 text-4xl font-black text-rose-300">
              !
            </div>
            <p className="mt-6 text-2xl font-bold">{state.title}</p>
            <p className="mt-2 text-white/60">{state.message}</p>
          </>
        )}

        {state.kind !== "working" && (
          <Link
            href="/"
            className="mt-10 block rounded-2xl bg-white py-4 text-lg font-bold text-[#04131a]"
          >
            Open dashboard
          </Link>
        )}
      </section>
    </main>
  );
}
