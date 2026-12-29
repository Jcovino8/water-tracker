"use client";

// 0189: the iOS widget and App Shortcuts (ios/App/FathomWidget, ios/App/App/LogWaterIntent.swift) log a bottle in one
// step, but nothing in the app said so. Native only: the web has neither, so this never renders there.
// Copy matches what ships: both intents use openAppWhenRun and log via /quick, the small Home Screen widget logs the
// bottle on tap, and the Lock Screen widgets only open the app. So: "one step", never "without opening Fathom".

import { useEffect, useState } from "react";
import { Icon, Sheet } from "@/components/ui";
import { Moji, type MojiName } from "@/components/tallymoji";
import { hasTag } from "@/components/tomorrow-card";
import { track } from "@/lib/analytics";
import { isNative } from "@/lib/native";
import { browserSupabase as sb } from "@/lib/supabase-browser";

const DISMISSED = "fathom.fasterlog.dismissed";

const WAYS: { moji: MojiName; title: string; body: string }[] = [
  { moji: "tap", title: "Home Screen widget", body: "Touch and hold your Home Screen, tap Edit, then Add Widget, and choose Fathom. Tap the widget to log your bottle. A Lock Screen version shows today at a glance." },
  { moji: "sparkle", title: "Ask Siri", body: "Say \u201cLog my bottle in Fathom.\u201d Fathom opens with your everyday bottle already logged." },
  { moji: "bolt", title: "Action Button or Back Tap", body: "In Settings, open Action Button and choose Shortcut, then Fathom, Log my bottle. On other iPhones, use Settings \u203a Accessibility \u203a Touch \u203a Back Tap." },
];

export function FasterLogSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Faster ways to log">
      <ul className="space-y-4 pb-2">
        {WAYS.map((w) => (
          <li key={w.title} className="flex items-start gap-3">
            <Moji name={w.moji} size={32} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-[0.9375rem] font-semibold">{w.title}</span>
              <span className="mt-0.5 block text-pretty text-[0.875rem] leading-snug text-ink-2">{w.body}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 pb-2 text-pretty text-[0.8125rem] text-ink-3">Every log from these shows up in Fathom right away, and you can undo it from Activity.</p>
    </Sheet>
  );
}

/** Manual (in-app) logs, counted on the server. Fails soft to 0, which hides the card. */
async function manualLogs(userId: string): Promise<number> {
  try {
    const { count, error } = await sb.from("water_entries").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("source", "manual");
    return error ? 0 : count ?? 0;
  } catch { return 0; }
}

/** One-time Home card: native, 3+ days in, 5+ manual logs, no tag, not dismissed. */
export function FasterLogCard({ show, userId, daysIn, onEligible }: { show: boolean; userId: string | null; daysIn: number; onEligible: (v: boolean) => void }) {
  const [ok, setOk] = useState(false);
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId || daysIn < 3 || !isNative()) return;
    try { if (localStorage.getItem(DISMISSED)) return; } catch { return; }
    let alive = true;
    Promise.all([manualLogs(userId), hasTag(userId)]).then(([n, tag]) => { if (alive) setOk(n >= 5 && !tag); });
    return () => { alive = false; };
  }, [userId, daysIn]);

  const eligible = ok && !gone;
  useEffect(() => { onEligible(eligible); }, [eligible, onEligible]);

  function dismiss() {
    try { localStorage.setItem(DISMISSED, "1"); } catch { /* storage disabled */ }
    track("faster_log", { from: "card", action: "dismiss" });
    setGone(true);
  }

  return (
    <>
      {eligible && show && (
        <section aria-label="Log your bottle in one step" className="mt-4 flex items-start gap-3 rounded-[20px] border border-line bg-surface p-4">
          <Moji name="bolt" size={28} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.9375rem] font-semibold">Log your bottle in one step</p>
            <p className="mt-0.5 text-pretty text-[0.8125rem] text-ink-2">Add the widget or ask Siri to log your bottle.</p>
            <button type="button" onClick={() => { track("faster_log", { from: "card", action: "open" }); setOpen(true); }}
              className="mt-2.5 h-9 rounded-full bg-surface-3 px-4 text-[0.8125rem] font-semibold">Show me</button>
          </div>
          <button type="button" aria-label="Dismiss faster ways to log" onClick={dismiss}
            className="-mr-3 -mt-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
        </section>
      )}
      <FasterLogSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
