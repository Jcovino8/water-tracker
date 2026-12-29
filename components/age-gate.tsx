"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { resetAnalytics } from "@/lib/analytics";
import { forgetThisDevice } from "@/lib/coach";
import { AGE_EVENT, checkAgeBand, storedAgeBand } from "@/lib/age-range";
import { Moji } from "@/components/tallymoji";
import { Button, Notice, useInertApp, useModalFocus } from "@/components/ui";

const subscribe = (cb: () => void) => { window.addEventListener(AGE_EVENT, cb); return () => window.removeEventListener(AGE_EVENT, cb); };

/** The stored Apple age band, updated live when checkAgeBand learns it. */
export function useAgeBand() {
  return useSyncExternalStore(subscribe, storedAgeBand, () => "unknown" as const);
}

/** Blocks the app when Apple reports the account holder is under 13. Teens, adults and unknown see no change. */
export function AgeGate() {
  const band = useAgeBand();
  useEffect(() => { checkAgeBand().catch(() => {}); }, []);
  if (band !== "under13") return null;
  return <UnderAge />;
}

function UnderAge() {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"" | "out" | "delete">("");
  const [err, setErr] = useState("");
  const card = useRef<HTMLDivElement>(null);
  // The app behind the gate must not be usable by keyboard or VoiceOver (0150). No Escape: the gate can't be dismissed.
  useModalFocus(true, card);
  useInertApp(true);

  async function signOut() {
    setBusy("out");
    resetAnalytics();
    await forgetThisDevice();
    await browserSupabase.auth.signOut().catch(() => {});
    window.location.replace("/login");
  }

  async function del() {
    setBusy("delete"); setErr("");
    const { data, error } = await browserSupabase.functions.invoke("delete-account", { body: {} });
    if (error || !(data as { ok?: boolean })?.ok) { setBusy(""); setErr("Couldn't delete the account. Try again in a minute."); return; }
    resetAnalytics();
    await forgetThisDevice();
    // Keep the age band so the gate still shows if someone signs up again on this device.
    try { const keep = localStorage.getItem("fathom:age-band"); localStorage.clear(); if (keep) localStorage.setItem("fathom:age-band", keep); } catch { /* storage disabled */ }
    await browserSupabase.auth.signOut().catch(() => {});
    window.location.replace("/get-started");
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="age-gate-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#f3eff8]/80 px-6 backdrop-blur-xl">
      <div ref={card} tabIndex={-1} className="w-full max-w-[400px] rounded-[24px] border border-line bg-surface p-6 text-center shadow-xl outline-none">
        <Moji name="lock" size={56} className="mx-auto" />
        <h1 id="age-gate-title" className="mt-4 text-[1.375rem] font-semibold">Fathom is for ages 13 and up</h1>
        <p className="mt-2 text-[0.9375rem] text-ink-2">
          Your Apple Account says you&apos;re under 13, so this account can&apos;t be used. If that&apos;s wrong, a parent can update the age in Settings, then open Fathom again.
        </p>
        {err && <div className="mt-4 text-left"><Notice>{err}</Notice></div>}
        {confirm ? (
          <div className="mt-6 space-y-3">
            <p className="text-[0.875rem] text-ink-2">This permanently deletes the account and everything in it. It can&apos;t be undone.</p>
            <Button variant="danger" size="lg" className="w-full" loading={busy === "delete"} disabled={!!busy} onClick={del}>Delete for good</Button>
            <Button variant="ghost" className="w-full" disabled={!!busy} onClick={() => setConfirm(false)}>Cancel</Button>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <Button size="lg" className="w-full" loading={busy === "out"} disabled={!!busy} onClick={signOut}>Sign out</Button>
            <Button variant="danger" size="lg" className="w-full" disabled={!!busy} onClick={() => setConfirm(true)}>Delete account</Button>
          </div>
        )}
      </div>
    </div>
  );
}
