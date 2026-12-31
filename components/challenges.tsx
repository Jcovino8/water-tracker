"use client";

import { useCallback, useEffect, useState } from "react";
import { putView, readView } from "@/lib/view-cache";
import Link from "next/link";
import { Challenge, createChallenge, Crew, errorText, fetchChallenges, fmtOz, leaveChallenge, respondChallenge } from "@/lib/tally";
import { PageLoader } from "@/components/fathom-logo";
import { Avatar, Button, Card, EmptyState, Field, Icon, Notice, Segmented, Sheet, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

const METRIC_LABEL: Record<string, string> = { goal_pct: "Goal points", goal_days: "Goal days", oz: "Most ounces" };
const METRIC_HINT: Record<Challenge["metric"], string> = {
  goal_pct: "Up to 100 points a day for reaching your own goal. Fair for everyone.",
  goal_days: "One point for each day you hit your goal.",
  oz: "Total ounces. Bigger goals have an edge.",
};

/** Competition ranks with ties: equal scores share a rank ("T-1"), and the next rank skips (1, T-2, T-2, 4). */
export function tieRanks(scores: (number | null | undefined)[]): string[] {
  return scores.map((v) => {
    if (v == null) return "–";
    const rank = 1 + scores.filter((o) => o != null && o > v).length;
    const tied = scores.filter((o) => o === v).length > 1;
    return tied ? `T-${rank}` : String(rank);
  });
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st… */
export function ordinal(n: number) {
  const t = n % 100;
  const suf = t >= 11 && t <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suf}`;
}

/** 0193: how a finished challenge went for me, or null if it isn't finished or I never joined. */
export function myResult(c: Challenge): { line: string; top: boolean } | null {
  if (!c.finished || c.my_status !== "joined") return null;
  const joined = c.standings.filter((s) => s.status === "joined");
  if (joined.every((s) => !s.score)) return { line: "Nobody scored this time", top: false };
  const me = joined.find((s) => s.is_me);
  if (!me) return null;
  const mine = me.score ?? 0;
  const rank = 1 + joined.filter((s) => (s.score ?? 0) > mine).length;
  const tied = joined.filter((s) => (s.score ?? 0) === mine).length > 1;
  if (rank === 1) return { line: tied ? "You tied for first" : "You won", top: true };
  return { line: `You finished ${ordinal(rank)} of ${joined.length}`, top: false };
}

const LENGTHS = [3, 7, 14, 30];
/** Challenges start when accepted and end at a local midnight, so a 7-day one lasts 6 to 7 days; snap to the nearest length the create sheet offers. */
export function rematchDays(c: Pick<Challenge, "starts_at" | "ends_at">) {
  const d = (Date.parse(c.ends_at) - Date.parse(c.starts_at)) / 864e5;
  return LENGTHS.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a));
}

const SEEN = (id: string) => `fathom.chal.seen.${id}`;
function markSeen(id: string) { try { localStorage.setItem(SEEN(id), "1"); } catch { /* storage disabled */ } }
function isSeen(id: string) { try { return !!localStorage.getItem(SEEN(id)); } catch { return true; } }

function Rematch({ c, friendIds, onDone }: { c: Challenge; friendIds: Set<string>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // Only people who joined and are still friends; create_challenge refuses anyone else.
  const others = c.standings.filter((s) => !s.is_me && s.status === "joined" && friendIds.has(s.id)).map((s) => s.id);
  if (!others.length || sent) return null;
  async function go() {
    if (busy || sent) return;
    setBusy(true);
    const r = await createChallenge(c.name, c.metric, rematchDays(c), others);
    setBusy(false);
    if (!r.ok) { toast(r.error || "Couldn't start the rematch."); return; }
    setSent(true); toast("Rematch sent"); onDone(); // one rematch per card, so a second tap can't send a duplicate
  }
  return <Button size="sm" variant="secondary" loading={busy} aria-label={`Start a rematch of ${c.name}`} onClick={go}>Rematch</Button>;
}

/** 0193: one in-app card on Home for a challenge I joined that finished in the last 3 days. Shown once per challenge. */
export function ChallengeResultCard({ show, onEligible }: { show: boolean; onEligible: (v: boolean) => void }) {
  const [c, setC] = useState<Challenge | null>(() => { const x = readView<Challenge>("home.challenge"); return x && !isSeen(x.id) ? x : null; });
  useEffect(() => { putView("home.challenge", c); }, [c]);
  useEffect(() => {
    let alive = true;
    fetchChallenges().then((list) => {
      if (!alive) return;
      const cutoff = Date.now() - 3 * 864e5;
      setC(list.find((x) => myResult(x) && Date.parse(x.ends_at) >= cutoff && !isSeen(x.id)) ?? null);
    }, () => {});
    return () => { alive = false; };
  }, []);
  const res = c && myResult(c);
  const ok = !!res;
  useEffect(() => { onEligible(ok); }, [ok, onEligible]);
  if (!c || !res || !show) return null;
  return (
    <section aria-label={`${c.name} is over`} className="mt-4 flex items-start gap-3 rounded-[20px] border border-line bg-surface p-4">
      <Link href="/social?tab=challenges" onClick={() => markSeen(c.id)} className="flex min-w-0 flex-1 items-start gap-3">
        <Moji name={res.top ? "crown" : "trophy"} size={28} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-semibold">{c.name} is over</span>
          <span className="mt-0.5 block text-[0.8125rem] text-ink-2">{res.line}</span>
          <span className="mt-2 inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-hydro">See results <Icon name="chevron" size={14} /></span>
        </span>
      </Link>
      <button type="button" aria-label={`Dismiss ${c.name} results`} onClick={() => { markSeen(c.id); setC(null); }}
        className="-mr-3 -mt-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
    </section>
  );
}

function scoreText(metric: string, score: number | null) {
  const n = score ?? 0;
  if (metric === "goal_pct") return `${Math.round(n)} pts`;
  if (metric === "goal_days") return `${n} d`;
  if (metric === "oz") return `${fmtOz(n)} oz`;
  return String(n);
}

function timeLeft(end: string, now: number) {
  const ms = new Date(end).getTime() - now;
  if (ms <= 0) return "Finished";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return d > 0 ? `${d}d ${h}h left` : `${h}h left`;
}

let cached: Challenge[] | null = null;
let inflight: Promise<Challenge[]> | null = null;
/** Warms the list while Friends is showing, so the Challenges tab opens with data. */
export function prefetchChallenges() {
  inflight ??= fetchChallenges().then((l) => { cached = l; return l; }).finally(() => { inflight = null; });
  return inflight;
}

/** `refresh`: reloads when it changes (a challenge arrived, or was answered from the bell). */
export function ChallengesTab({ friends, onAddFriend, refresh }: { friends: Crew["friends"]; onAddFriend?: () => void; refresh?: string }) {
  const [list, setList] = useState<Challenge[] | null>(() => cached);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState<null | { picked: string[]; days?: string }>(null);
  const [now, setNow] = useState(() => (cached ? Date.now() : 0));

  const load = useCallback(async () => {
    try {
      const l = await prefetchChallenges();
      setList(l); setNow(Date.now()); setError("");
      for (const c of l) if (myResult(c)) markSeen(c.id); // 0193: seeing the result here retires the Home card
    } catch (e) { setError(errorText(e)); setList([]); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
  useEffect(() => { load(); }, [load, refresh]);

  const friendIds = new Set(friends.map((f) => f.id));
  async function act(p: Promise<{ ok: boolean; error?: string }>, msg: string) {
    const r = await p;
    if (!r.ok) { setError(r.error || "Something went wrong."); return; }
    toast(msg); load();
  }

  return (
    <div className="mt-5">
      <div data-tour="crew-challenges"><Button className="w-full" onClick={() => setCreating({ picked: [] })} disabled={friends.length === 0}><Icon name="plus" size={18} /> New challenge</Button></div>
      {friends.length === 0 && <p className="mt-2 text-center text-[0.8125rem] text-ink-3">Add a friend first to challenge them.</p>}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      {list === null ? (
        !error && <PageLoader className="min-h-[30dvh]" />
      ) : list.length === 0 ? (
        <Card className="mt-5">
          {friends.length === 0 ? (
            <EmptyState moji="trophy" title="No challenges yet" body="Add a friend first, then race to your goals."
              action={onAddFriend && <Button variant="secondary" onClick={onAddFriend}>Add a friend</Button>} />
          ) : (
            <EmptyState moji="trophy" title="No challenges yet" body="Race friends to your own goals. Everyone can win a day."
              action={<Button variant="secondary" className="h-auto min-h-11 px-5 py-2.5 leading-snug" onClick={() => setCreating({ picked: friends.slice(0, 3).map((f) => f.id), days: "3" })}>
                Start a 3-day race with {listNames(friends.slice(0, 3).map((f) => f.display_name.split(" ")[0]))}
              </Button>} />
          )}
        </Card>
      ) : (
        <div className="mt-5 space-y-3">
          {list.map((c) => {
            // 0110: nobody has scored yet, so no ranks; list by name instead.
            const unranked = c.standings.every((s) => s.status !== "joined" || !s.score);
            const standings = unranked ? [...c.standings].sort((a, b) => a.display_name.localeCompare(b.display_name)) : c.standings;
            const ranks = unranked ? standings.map(() => "") : tieRanks(standings.map((s) => (s.status === "joined" ? s.score ?? 0 : null)));
            const leaderScore = c.standings.find((s) => s.status === "joined")?.score;
            return (
              <Card key={c.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Moji name={c.finished ? "crown" : "trophy"} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[1.0625rem] font-semibold">{c.name}</p>
                    <p className="text-[0.8125rem] text-ink-3">{METRIC_LABEL[c.metric] ?? "Challenge"} · {c.pending ? `${c.days ?? 7} days, not started` : timeLeft(c.ends_at, now)}</p>
                  </div>
                </div>
                {c.pending && c.is_creator && (
                  <p className="mt-3 text-[0.875rem] text-ink-2">
                    {c.standings.some((s) => s.status === "invited") ? "Waiting for a friend to accept. The clock starts then." : "Nobody accepted this one."}
                  </p>
                )}
                {c.my_status === "invited" ? (
                  <div className="mt-4">
                    <p className="text-[0.875rem] text-ink-2">{c.creator_name} challenged you. {c.pending ? "It starts when you accept." : "It's already underway."}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="sm" variant="secondary" onClick={() => act(respondChallenge(c.id, false), "Declined")}>Decline</Button>
                      <Button size="sm" onClick={() => act(respondChallenge(c.id, true), "Challenge on")}>Accept</Button>
                    </div>
                  </div>
                ) : (
                  <ol className="mt-4 space-y-2">
                    {standings.map((s, i) => (
                      <li key={s.id} className={`flex items-center gap-3 rounded-[14px] px-3 py-2 ${s.is_me ? "bg-hydro/[0.08]" : "bg-surface-2"}`}>
                        {!unranked && <span className={`num min-w-5 text-center font-bold text-ink-3 ${ranks[i].startsWith("T") ? "text-[0.75rem]" : "text-[0.9375rem]"}`}>{ranks[i]}</span>}
                        <Avatar name={s.display_name} url={s.avatar_url} size={30} />
                        <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{s.display_name}{s.is_me && <span className="text-ink-3"> (you)</span>}</span>
                        <span className="num text-[16px] font-bold">
                          {s.status !== "joined" ? <span className="text-[0.75rem] font-normal text-ink-3">Invited</span> : c.pending ? <span className="text-[0.75rem] font-normal text-ink-3">Ready</span> : scoreText(c.metric, s.score)}
                        </span>
                        {c.finished && s.status === "joined" && (s.score ?? 0) > 0 && s.score === leaderScore && <Moji name="crown" size={18} />}
                      </li>
                    ))}
                  </ol>
                )}
                {(() => {
                  const res = myResult(c);
                  if (!res) return null;
                  return (
                    <div className="mt-3 flex items-center gap-3">
                      <p className="min-w-0 flex-1 text-[0.9375rem] font-semibold">{res.line}</p>
                      <Rematch c={c} friendIds={friendIds} onDone={load} />
                    </div>
                  );
                })()}
                {c.my_status === "joined" && !c.finished && (() => {
                  // The server only cancels when nobody else has joined; otherwise the creator just leaves (0082).
                  const cancels = c.is_creator && !c.standings.some((s) => !s.is_me && s.status === "joined");
                  return (
                    <button type="button" className="mt-3 text-[0.8125rem] text-ink-3 hover:text-bad"
                      onClick={() => confirm(cancels ? "Cancel this challenge for everyone?" : c.is_creator ? "Leave this challenge? It keeps going for everyone else." : "Leave this challenge?") && act(leaveChallenge(c.id), cancels ? "Challenge canceled" : "Left challenge")}>
                      {cancels ? "Cancel challenge" : "Leave"}
                    </button>
                  );
                })()}
              </Card>
            );
          })}
        </div>
      )}
      <CreateSheet key={creating ? creating.picked.join(",") + (creating.days ?? "") : "closed"} open={!!creating} preset={creating} friends={friends}
        onClose={() => setCreating(null)} onDone={() => { setCreating(null); toast("Challenge sent"); load(); }} />
    </div>
  );
}

function listNames(n: string[]) {
  return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

function CreateSheet({ open, preset, friends, onClose, onDone }: {
  open: boolean; preset: { picked: string[]; days?: string } | null; friends: Crew["friends"]; onClose: () => void; onDone: () => void;
}) {
  const [name, setName] = useState("Hydration showdown");
  const [metric, setMetric] = useState<Challenge["metric"]>("goal_pct");
  const [days, setDays] = useState(preset?.days ?? "7");
  const [picked, setPicked] = useState<string[]>(preset?.picked ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    if (!name.trim()) return setErr("Give it a name.");
    if (!picked.length) return setErr("Pick at least one friend.");
    setBusy(true); setErr("");
    const r = await createChallenge(name.trim(), metric, Number(days), picked);
    setBusy(false);
    if (!r.ok) return setErr(r.error || "Couldn't create challenge.");
    setPicked([]); setName("Hydration showdown"); onDone();
  }

  return (
    <Sheet open={open} onClose={onClose} title="New challenge">
      <div className="space-y-4">
        <Field label="Name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <div>
          <Segmented label="Challenge metric" value={metric} onChange={setMetric} options={[{ value: "goal_pct", label: "Goal points" }, { value: "goal_days", label: "Goal days" }, { value: "oz", label: "Most ounces" }]} />
          <p className="mt-1.5 px-1 text-[0.8125rem] text-ink-3">{METRIC_HINT[metric]}</p>
        </div>
        <Segmented label="Challenge length" value={days} onChange={setDays} options={["3", "7", "14", "30"].map((d) => ({ value: d, label: `${d} days` }))} />
        <div className="max-h-56 divide-y divide-line overflow-y-auto rounded-[16px] border border-line">
          {friends.map((f) => {
            const on = picked.includes(f.id);
            return (
              <button key={f.id} type="button" onClick={() => setPicked((p) => on ? p.filter((x) => x !== f.id) : [...p, f.id])} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
                <Avatar name={f.display_name} url={f.avatar_url} size={32} />
                <span className="min-w-0 flex-1 truncate">{f.display_name}</span>
                <span className={`grid h-6 w-6 place-items-center rounded-full border ${on ? "border-hydro bg-hydro text-white" : "border-line"}`}>{on && <Icon name="check" size={14} />}</span>
              </button>
            );
          })}
        </div>
        {err && <Notice>{err}</Notice>}
        <Button className="w-full" loading={busy} onClick={submit}>Send challenge</Button>
        <p className="text-center text-[0.8125rem] text-ink-3">It starts when a friend accepts.</p>
      </div>
    </Sheet>
  );
}
