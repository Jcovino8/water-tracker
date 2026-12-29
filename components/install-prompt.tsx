"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";

const KEY = "tally_install_dismissed";
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function registerServiceWorker() {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }
}

export function isStandalone() {
  return typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
}

/** Card nudging users to add Fathom to their Home Screen (needed for iPhone notifications). */
export function InstallPrompt({ show = true, onEligible }: { show?: boolean; onEligible?: (v: boolean) => void } = {}) {
  const [mode, setMode] = useState<null | "ios" | "android">(null);
  const [bip, setBip] = useState<BIPEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    const dismissed = Number(localStorage.getItem(KEY) || 0);
    if (Date.now() - dismissed < 14 * 864e5) return; // re-ask after two weeks
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- environment detection on mount
    if (ios) setMode("ios");
    const onBip = (e: Event) => { e.preventDefault(); setBip(e as BIPEvent); setMode("android"); };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  useEffect(() => { onEligible?.(!!mode); }, [mode, onEligible]);

  if (!mode || !show) return null;
  const dismiss = () => { localStorage.setItem(KEY, String(Date.now())); setMode(null); };

  return (
    <div className="mt-4 rounded-[20px] border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
        <img src="/icons/icon-192.png" alt="" className="h-11 w-11 rounded-[12px]" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold">Add Fathom to your Home Screen</p>
          <p className="mt-0.5 text-[0.8125rem] text-ink-2">Opens full screen like an app, and unlocks coach reminders.</p>
        </div>
        <button type="button" aria-label="Dismiss" onClick={dismiss} className="-m-3 grid h-11 w-11 shrink-0 place-items-center text-ink-3"><Icon name="close" size={18} /></button>
      </div>
      {mode === "ios" ? (
        <ol className="mt-3 space-y-2 text-[0.875rem] text-ink-2">
          <li className="flex items-center gap-2"><span className="num grid h-6 w-6 place-items-center rounded-full bg-surface-3 text-[13px] font-bold text-ink">1</span>
            Tap <span className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-1.5 py-0.5 text-ink"><ShareGlyph /> Share</span> in Safari</li>
          <li className="flex items-center gap-2"><span className="num grid h-6 w-6 place-items-center rounded-full bg-surface-3 text-[13px] font-bold text-ink">2</span>
            Choose <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-ink">Add to Home Screen</span></li>
          <li className="flex items-center gap-2"><span className="num grid h-6 w-6 place-items-center rounded-full bg-surface-3 text-[13px] font-bold text-ink">3</span>
            Open Fathom from the new icon</li>
        </ol>
      ) : (
        <button type="button" onClick={async () => { await bip?.prompt(); const r = await bip?.userChoice; if (r?.outcome === "accepted") setMode(null); }}
          className="mt-3 h-11 w-full rounded-full bg-ink text-[0.9375rem] font-semibold text-white active:scale-[0.98]">Install Fathom</button>
      )}
    </div>
  );
}

function ShareGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" />
    </svg>
  );
}
