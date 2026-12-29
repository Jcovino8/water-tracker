"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { snoozeReminder } from "@/lib/coach";
import { fetchSchedule } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { Button, haptic } from "@/components/ui";

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "Remind me in an hour" from a reminder push (0147): one once-reminder, then home. */
export default function SnoozePage() {
  const router = useRouter();
  const ran = useRef(false);
  const [state, setState] = useState<{ kind: "working" } | { kind: "set"; at: Date } | { kind: "quiet" } | { kind: "error" }>({ kind: "working" });

  async function run() {
    setState({ kind: "working" });
    try {
      const sched = await fetchSchedule();
      const r = await snoozeReminder(sched.bed_minute);
      haptic(12);
      setState(r);
      setTimeout(() => router.replace("/"), 2500);
    } catch {
      setState({ kind: "error" });
    }
  }

  useEffect(() => {
    // StrictMode mounts twice: the guard lives inside the timer so the surviving mount is the one that runs.
    const t = setTimeout(() => { if (ran.current) return; ran.current = true; run(); }, 0);
    return () => clearTimeout(t);
    // run once on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid min-h-[70dvh] place-items-center text-center">
      {state.kind === "working" && (
        <div>
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" />
          <p className="caps mt-5 text-[0.6875rem] text-ink-3">Setting a reminder</p>
        </div>
      )}
      {state.kind !== "working" && (
        <div role="status" className="max-w-[300px]">
          <Moji name={state.kind === "quiet" ? "moon" : "hourglass"} size={96} className="mx-auto" />
          <p className="num mt-5 text-[30px] font-bold uppercase leading-none">
            {state.kind === "set" ? "Reminder set" : state.kind === "quiet" ? "Quiet hours" : "Couldn't set it"}
          </p>
          <p className="mt-2 text-[0.9375rem] text-ink-2">
            {state.kind === "set" ? `I'll nudge you at ${clock(state.at)}.` : state.kind === "quiet" ? "You're done for tonight. Reminders pick up tomorrow." : "Check your connection and try again."}
          </p>
          {state.kind === "error" ? (
            <div className="mt-6 flex justify-center gap-3">
              <Link href="/" className="flex min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-semibold text-ink-2">Back to Today</Link>
              <Button onClick={run}>Try again</Button>
            </div>
          ) : (
            <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-surface-3 px-5 text-[0.9375rem] font-semibold">Back to Today</Link>
          )}
        </div>
      )}
    </div>
  );
}
