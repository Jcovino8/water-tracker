"use client";

import { connectHealthKit, disconnectHealthKit, useIsNative } from "@/lib/native";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  finishWhoop,
  connectWhoop, createAppleToken, disconnectHealth, errorText, fetchHealthConnections, HealthConnection, HealthProvider, syncHealthNow,
} from "@/lib/tally";
import { Moji, MojiName } from "@/components/tallymoji";
import { Button, Card, Icon, Notice, PageHeader, SectionHeader, Sheet, Skeleton, toast } from "@/components/ui";

const INGEST_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://wlxxncpqcejeeapxpxvf.supabase.co"}/functions/v1/health-sync`;

const PROVIDERS: { id: HealthProvider; name: string; moji: MojiName; blurb: string; soon?: string }[] = [
  { id: "whoop", name: "WHOOP", moji: "bolt", blurb: "Workouts, strain, recovery and sleep. Syncs every hour." },
  { id: "apple", name: "Apple Health", moji: "heart", blurb: "Reads exercise minutes, active energy and sleep to adjust your goal. Saves the water you log to Apple Health." },
];

function ago(iso: string | null) {
  if (!iso) return "Not synced yet";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "Synced just now" : m < 60 ? `Synced ${m} min ago` : m < 1440 ? `Synced ${Math.round(m / 60)} h ago` : `Synced ${Math.round(m / 1440)} d ago`;
}

export default function HealthPage() {
  const [conns, setConns] = useState<HealthConnection[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [appleOpen, setAppleOpen] = useState(false);
  const native = useIsNative();

  const load = useCallback(async () => {
    try { setConns(await fetchHealthConnections()); } catch (e) { setError(errorText(e)); setConns([]); }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("connected") === "whoop") toast("WHOOP connected");
    const err = q.get("error");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the OAuth result
    if (err) setError(err === "denied" ? "WHOOP access wasn't granted." : err === "expired" ? "That link expired. Try connecting again." : "Couldn't connect WHOOP. Try again.");
    if (q.size) window.history.replaceState(null, "", "/health");
    const code = q.get("whoop_code"), state = q.get("state");
    if (code && state) {
      // Bound WHOOP connect (0087): finish it as the signed-in user.
      setBusy("whoop");
      finishWhoop(code, state).then(() => toast("WHOOP connected"), (e) => setError(errorText(e))).finally(() => { setBusy(null); load(); });
      return;
    }
    load();
  }, [load]);

  const conn = (p: HealthProvider) => conns?.find((c) => c.provider === p);

  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key); setError("");
    try { await fn(); if (ok) toast(ok); await load(); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }

  return (
    <div>
      <PageHeader title="Health sync" subtitle="Connected apps"
        right={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="chevron" size={18} className="rotate-180" /></Link>} />

      <p className="mt-3 text-[0.875rem] leading-relaxed text-ink-2">Connect a wearable and your daily goal adjusts by itself for workouts, recovery and sleep.</p>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}

      <div className="mt-5 space-y-3">
        {conns === null ? <><Skeleton className="h-28" /><Skeleton className="h-28" /></> : PROVIDERS.map((p) => {
          const c = conn(p.id);
          return (
            <Card key={p.id} className="p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-surface-2"><Moji name={p.moji} size={26} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[1rem] font-semibold">{p.name}</p>
                    {c && <span className="rounded-full bg-good/15 px-2 py-0.5 text-[0.6875rem] font-semibold text-good">Connected</span>}
                    {p.soon && <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-3">{p.soon}</span>}
                  </div>
                  <p className="mt-0.5 text-[0.8125rem] text-ink-3">{c ? (c.last_error ? c.last_error : ago(c.last_sync_at)) : p.id === "apple" && !native ? "Workouts, exercise minutes, active energy and sleep from your iPhone, sent by a Shortcut to adjust your goal." : p.blurb}</p>
                </div>
              </div>
              {!p.soon && (
                <div className="mt-4 flex gap-2">
                  {p.id === "whoop" && !c && <Button size="sm" loading={busy === "whoop"} onClick={() => run("whoop", connectWhoop)}>Connect WHOOP</Button>}
                  {p.id === "whoop" && c && <Button size="sm" variant="secondary" loading={busy === "sync"} onClick={() => run("sync", syncHealthNow, "Synced")}>Sync now</Button>}
                  {p.id === "apple" && native && <Button size="sm" variant={c ? "secondary" : "primary"} loading={busy === "hk"} onClick={() => run("hk", async () => { const r = await connectHealthKit(); if (!r.ok) throw new Error(r.error || "Couldn't read Apple Health."); }, c ? "Synced" : "Apple Health connected")}>{c ? "Sync now" : "Connect Apple Health"}</Button>}
                  {p.id === "apple" && !native && <Button size="sm" variant={c ? "secondary" : "primary"} onClick={() => setAppleOpen(true)}>{c ? "Setup guide" : "Set up"}</Button>}
                  {c && (
                    <button type="button" className="ml-auto text-[0.8125rem] text-ink-3 hover:text-bad"
                      onClick={() => confirm(`Disconnect ${p.name}? ${p.id === "apple" ? "Synced activity is" : "Synced workouts are"} removed from today's goal.${p.id === "apple" && native ? " Fathom stops saving water to Apple Health. To remove Fathom's access fully, go to Settings › Apps › Health › Data Access & Devices › Fathom." : ""}`) && run(`d-${p.id}`, () => { if (p.id === "apple") disconnectHealthKit(); return disconnectHealth(p.id); }, `${p.name} disconnected`)}>
                      Disconnect
                    </button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <SectionHeader title="How your goal adapts" />
      <Card className="divide-y divide-line p-0">
        {[
          ["bolt", "Workouts", "Workouts raise your goal, and harder or longer sessions raise it more. Synced or logged by hand."],
          ["flame", "Sauna & steam room", "Dry sauna and steam room sessions raise your goal."],
          ["bed", "Recovery & sleep", "Low recovery or a short night's sleep adds a little extra."],
          ["up", "Yesterday", "Fell well short yesterday? Part of the gap is added back today."],
          ["coffee", "Caffeine", "Several coffees or energy drinks in a day nudge your goal up."],
          ["moon", "Alcohol", "Alcoholic drinks raise your goal."],
          ["sun", "Heat", "Hot days raise your goal, if you turn it on."],
          ["drop", "Other drinks", "Coffee, tea, juice and other drinks count toward your goal, weighted by how hydrating they are."],
        ].map(([m, t, b]) => (
          <div key={t} className="flex gap-3 px-4 py-3">
            <Moji name={m as MojiName} size={22} />
            <span><span className="block text-[0.875rem] font-semibold">{t}</span><span className="block text-[0.8125rem] leading-snug text-ink-3">{b}</span></span>
          </div>
        ))}
        <div className="space-y-1.5 px-4 py-3 text-[0.75rem] leading-snug text-ink-3">
          <p>Tap × on any adjustment on Today to remove it for the day.</p>
          <p>An estimate, not medical advice. If you have a heart or kidney condition, are pregnant, or have been told to limit fluids, check with your doctor.</p>
        </div>
      </Card>

      <AppleSheet open={appleOpen} onClose={() => { setAppleOpen(false); load(); }} hasToken={!!conn("apple")} />
    </div>
  );
}

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="caps text-[0.625rem] text-ink-3">{label}</p>
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(value).catch(() => {}); toast("Copied"); }}
        className="mt-1 flex w-full items-center gap-2 rounded-[12px] bg-surface-2 px-3 py-2.5 text-left">
        <span className="num min-w-0 flex-1 truncate font-mono text-[12px]">{value}</span><Icon name="copy" size={15} className="text-hydro" />
      </button>
    </div>
  );
}

function AppleSheet({ open, onClose, hasToken }: { open: boolean; onClose: () => void; hasToken: boolean }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function make() {
    setBusy(true); setErr("");
    try { setToken(await createAppleToken()); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  const body = `{"exercise_minutes": <Exercise Minutes>, "active_kcal": <Active Energy>, "sleep_hours": <Sleep>, "wake_time": "<Wake HH:MM>", "bed_time": "<Bedtime HH:MM>"}`;
  return (
    <Sheet open={open} onClose={onClose} title="Apple Health">
      <div className="space-y-4 text-[0.875rem]">
        <p className="text-ink-2">Apple doesn&apos;t let web apps read Health directly, so a Shortcut on your iPhone sends today&apos;s totals to Fathom.</p>
        {!token ? (
          <>
            {hasToken && <Notice tone="info">You already have a key. Creating a new one stops the old one from working.</Notice>}
            <Button className="w-full" variant={hasToken ? "secondary" : "primary"} loading={busy} onClick={make}>{hasToken ? "Create a new key" : "Create my key"}</Button>
            {err && <Notice>{err}</Notice>}
          </>
        ) : (
          <Copy label="Your key (shown once)" value={token} />
        )}
        <Copy label="URL" value={INGEST_URL} />
        <ol className="list-decimal space-y-2 pl-5 text-ink-2">
          <li>Open Shortcuts, tap +, name it &quot;Fathom Sync&quot;.</li>
          <li>Add <b>Find Health Samples</b>: type Exercise Minutes, start date is today. Then <b>Calculate Statistics</b> → Sum.</li>
          <li>Repeat for <b>Active Energy</b> (Sum) and optionally <b>Sleep</b> from last night (Sum, in hours).</li>
          <li>Add <b>Get Contents of URL</b>: paste the URL, method POST, header <span className="font-mono">Authorization</span> = <span className="font-mono">Bearer</span> + your key, body JSON with the fields below.</li>
          <li>In Automation, run it every few hours (Time of Day) or when you close the Fitness app.</li>
        </ol>
        <Copy label="JSON body" value={body} />
      </div>
    </Sheet>
  );
}
