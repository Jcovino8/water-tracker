"use client";

import { isNative } from "@/lib/native";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCachedState } from "@/lib/view-cache";
import { cancelOneOffReminder, CoachSettings, disableReminders, fetchOneOffReminders, type OneOffReminder, enableReminders, fetchAiConsent, fetchCoachSettings, setAiConsent, pushSupport, PushSupport, saveCoachSettings, sendTestReminder } from "@/lib/coach";
import { clearChat, errorText, fmtTime } from "@/lib/tally";
import { Moji, MojiName } from "@/components/tallymoji";
import { Button, Card, Field, Icon, Label, Notice, SectionHeader, Segmented, Skeleton, Toggle, toast } from "@/components/ui";

const KINDS: { moji: MojiName; title: string; body: string }[] = [
  { moji: "sunrise", title: "Start strong", body: "If nothing's logged well after you wake up." },
  { moji: "hourglass", title: "Dry spell", body: "Right before the time of day you usually stop drinking." },
  { moji: "bottle", title: "Behind pace", body: "When you're a full bottle behind and haven't had a drink in a while." },
  { moji: "flame", title: "Streak saver", body: "In the evening, if your streak is on the line." },
  { moji: "party", title: "Goal hit", body: "A quick celebration when you reach your goal." },
];

const fmt = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };

/** Reminder settings, quiet hours and AI consent: shown in a sheet from Profile and on /coach/reminders. */
export function RemindersPanel() {
  const [s, setS] = useCachedState<CoachSettings | null>("reminders.settings", null);
  const [support, setSupport] = useState<PushSupport>("supported");
  const [hasDevice, setHasDevice] = useCachedState("reminders.device", false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ai, setAi] = useCachedState<boolean | null>("reminders.ai", null);
  const [once, setOnce] = useCachedState<OneOffReminder[]>("reminders.once", []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- environment detection on mount
    setSupport(pushSupport());
    fetchCoachSettings().then(setS).catch((e) => setError(errorText(e)));
    fetchAiConsent().then((c) => setAi(!!c)).catch(() => setAi(false));
    fetchOneOffReminders().then(setOnce).catch(() => {});
    if (isNative()) { setHasDevice(true); return; }
    navigator.serviceWorker?.getRegistration("/").then((r) => r?.pushManager.getSubscription()).then((sub) => setHasDevice(!!sub)).catch(() => {});
  }, [setS, setAi, setOnce, setHasDevice]);

  async function toggle(on: boolean) {
    setBusy("toggle"); setError("");
    try {
      if (on) { await enableReminders(); setHasDevice(true); toast("Coach reminders on"); }
      else { await disableReminders(); setHasDevice(false); toast("Coach reminders off"); }
      setS((x) => x && { ...x, enabled: on });
    } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }

  async function update(patch: Partial<CoachSettings>) {
    if (!s) return;
    const prev = s; setS({ ...s, ...patch });
    try { await saveCoachSettings(patch); } catch (e) { setS(prev); setError(errorText(e)); }
  }

  async function toggleAi(next: boolean) {
    setError("");
    try {
      await setAiConsent(next); setAi(next);
      toast(next ? "AI coach on" : "AI coach off");
      if (!next && confirm("Also delete your coach conversation and everything the coach remembers about you?")) {
        await clearChat(); toast("Coach history deleted");
      }
    } catch (e) { setError(errorText(e)); }
  }

  const on = !!s?.enabled && hasDevice;

  return (
    <div>
      {error && <div className="mb-3"><Notice>{error}</Notice></div>}

      {!s ? <div className="mt-5 space-y-3"><Skeleton className="h-28" /><Skeleton className="h-40" /></div> : (
        <>
          <Card className="p-4">
            <div className="flex items-start gap-4">
              <Moji name={on ? "sparkle" : "moon"} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[1.0625rem] font-semibold">{on ? "Your coach is on" : "Get timely nudges"}</p>
                <p className="mt-1 text-[0.875rem] text-ink-2">Reminders are based on your own rhythm, not a fixed timer. Most days you&apos;ll get two or fewer.</p>
              </div>
              {support === "supported" && <Toggle label="Coach reminders" checked={on} onChange={toggle} />}
            </div>
            {support === "needs-install" && (
              <div className="mt-4 rounded-[14px] bg-surface-2 p-4 text-[0.875rem] text-ink-2">
                iPhone only allows notifications from apps on your Home Screen. In Safari tap <span className="text-ink">Share</span> › <span className="text-ink">Add to Home Screen</span>, then open Fathom from the new icon and come back here.
              </div>
            )}
            {support === "unsupported" && <div className="mt-4"><Notice tone="info">This browser doesn&apos;t support notifications. Try Safari on iPhone or Chrome.</Notice></div>}
            {busy === "toggle" && <p className="mt-3 text-[0.8125rem] text-ink-3">Waiting for permission…</p>}
            {on && (
              <Button variant="secondary" size="sm" className="mt-4" loading={busy === "test"} onClick={async () => {
                setBusy("test"); setError("");
                try { await sendTestReminder(); toast("Test sent"); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
              }}>Send a test notification</Button>
            )}
          </Card>

          {once.length > 0 && (
            <>
              <SectionHeader title="Scheduled" />
              <Card className="divide-y divide-line">
                {once.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 py-2 pl-4 pr-1.5">
                    <Moji name="hourglass" size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.9375rem] font-semibold">{dayWord(r.fire_at)} · {fmtTime(r.fire_at)}</span>
                      {r.note && <span className="block truncate text-[0.8125rem] text-ink-3">{r.note}</span>}
                    </span>
                    <button type="button" aria-label={`Remove reminder for ${dayWord(r.fire_at)} at ${fmtTime(r.fire_at)}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 active:bg-surface-2"
                      onClick={async () => {
                        const prev = once; setOnce((l) => l.filter((x) => x.id !== r.id));
                        try { await cancelOneOffReminder(r.id); toast("Reminder removed"); } catch (e) { setOnce(prev); setError(errorText(e)); }
                      }}><Icon name="close" size={16} /></button>
                  </div>
                ))}
                {!on && <p className="px-4 py-3 text-[0.8125rem] text-ink-2">Notifications are off on this device. Turn on coach reminders above so these can reach you.</p>}
              </Card>
            </>
          )}

          <div id="quiet" className="scroll-mt-4" /><SectionHeader title="Quiet hours" />
          <Card className="p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="From" type="time" value={s.quiet_start} onChange={(e) => e.target.value && update({ quiet_start: e.target.value })} />
              <Field label="Until" type="time" value={s.quiet_end} onChange={(e) => e.target.value && update({ quiet_end: e.target.value })} />
            </div>
            <p className="mt-3 text-[0.8125rem] text-ink-3">No reminders or friend nudge alerts from {fmt(s.quiet_start)} to {fmt(s.quiet_end)}, and wearables sync less often. Your coach also stays quiet outside your wake and bed times.</p>
          </Card>

          <SectionHeader title="Daily limit" />
          <Card className="p-4">
            <Segmented label="Reminders per day" value={String(s.max_per_day)} onChange={(v) => update({ max_per_day: Number(v) })}
              options={[{ value: "2", label: "Light · 2" }, { value: "4", label: "Normal · 4" }, { value: "6", label: "Push me · 6" }]} />
            <p className="mt-3 text-[0.8125rem] text-ink-3">At most {s.max_per_day} a day, and never more than one every 90 minutes.</p>
          </Card>

          <SectionHeader title="What you'll hear about" />
          <Card className="divide-y divide-line">
            {KINDS.map((k) => (
              <div key={k.title} className="flex items-start gap-3 px-4 py-3.5">
                <Moji name={k.moji} size={26} className="mt-0.5" />
                <div><p className="text-[0.9375rem] font-medium">{k.title}</p><p className="text-[0.8125rem] text-ink-3">{k.body}</p></div>
              </div>
            ))}
          </Card>
          <SectionHeader title="AI coach" />
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[0.9375rem] font-medium">AI coach: {ai ? "On" : "Off"}</p>
                <p className="mt-0.5 text-[0.8125rem] text-ink-3">When on, your coach messages and hydration data are sent to Groq, an outside AI provider, to write replies. Reminders work either way. <Link href="/privacy" className="text-hydro">Privacy policy</Link></p>
              </div>
              {ai !== null && <Toggle label="AI coach" checked={ai} onChange={toggleAi} />}
            </div>
          </Card>
          <Label className="mt-4 px-1 normal-case tracking-normal">Times follow your phone&apos;s time zone.</Label>
        </>
      )}
    </div>
  );
}

function dayWord(iso: string) {
  const d = new Date(iso), now = new Date();
  const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  if (key(d) === key(now)) return "Today";
  if (key(d) === key(tomorrow)) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "long" });
}
