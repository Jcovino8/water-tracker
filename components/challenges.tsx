"use client";

import { useCallback, useEffect, useState } from "react";
import { putView, readView } from "@/lib/view-cache";
import Link from "next/link";
import { Challenge, createChallenge, Crew, errorText, fetchChallenges, fmtOz, leaveChallenge, respondChallenge } from "@/lib/tally";
import { CrewCard, CrewEmpty, CrewLink } from "@/components/crew-card";
import { Avatar, Button, Field, Icon, Notice, SectionHeader, Segmented, Sheet, toast } from "@/components/ui";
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
/** One request at a time, and the last list kept for the next visit. */
function prefetchChallenges() {
  inflight ??= fetchChallenges().then((l) => { cached = l; return l; }).finally(() => { inflight = null; });
  return inflight;
}

/** The list, kept fresh. `refresh` reloads it when it changes (a challenge arrived, or was answered from the bell). */
export function useChallenges(refresh?: string) {
  const [list, setList] = useState<Challenge[] | null>(() => cached);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => (cached ? Date.now() : 0));
  const load = useCallback(async () => {
    try { const l = await prefetchChallenges(); setList(l); setNow(Date.now()); setError(""); }
    catch (e) { setError(errorText(e)); setList((l) => l ?? []); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
  useEffect(() => { void load(); }, [load, refresh]);
  return { list, error, now, load };
}

/** Where I am in a running challenge, in words. */
function standing(c: Challenge) {
  const joined = c.standings.filter((s) => s.status === "joined");
  if (joined.every((s) => !s.score)) return "Nobody has scored yet"; // 0110
  const rank = tieRanks(joined.map((s) => s.score ?? 0))[joined.findIndex((s) => s.is_me)];
  if (!rank) return "Underway";
  const place = ordinal(Number(rank.replace("T-", "")));
  return rank.startsWith("T-") ? `Tied for ${place}` : `You're ${place} of ${joined.length}`;
}
function summary(c: Challenge, now: number) {
  if (c.my_status === "invited") return `${c.creator_name} challenged you`;
  if (c.pending) return c.standings.some((s) => s.status === "invited") ? "Waiting for a friend to accept" : "Nobody accepted this one";
  return c.finished ? myResult(c)?.line ?? "Finished" : `${standing(c)} · ${timeLeft(c.ends_at, now)}`;
}

/** Finished challenges stay in the main list this long, then move under Past. */
const RECENT = 7 * 864e5;

/** Crew's Challenges section: one line per challenge. The full standings and actions open in a sheet. */
export function ChallengesSection({ friends, challenges, creating, onCreate, onAddFriend }: {
  friends: Crew["friends"]; challenges: ReturnType<typeof useChallenges>; creating: boolean; onCreate: (open: boolean) => void; onAddFriend: () => void;
}) {
  const { list, now, load } = challenges;
  const [openId, setOpenId] = useState<string | null>(null);
  const [past, setPast] = useState(false);
  const [error, setError] = useState("");
  const order = (c: Challenge) => (c.my_status === "invited" && !c.finished ? 0 : c.finished ? 3 : c.pending ? 2 : 1);
  const sorted = [...(list ?? [])].sort((a, b) => order(a) - order(b));
  const isPast = (c: Challenge) => c.finished && now - Date.parse(c.ends_at) > RECENT;
  const old = sorted.filter(isPast), rows = past ? sorted : sorted.filter((c) => !isPast(c));
  const open = list?.find((c) => c.id === openId) ?? null;
  // 0193: a result shown here retires the Home card.
  useEffect(() => { for (const c of list ?? []) if (myResult(c)) markSeen(c.id); }, [list]);

  async function act(p: Promise<{ ok: boolean; error?: string }>, msg: string, close: boolean) {
    const r = await p;
    if (!r.ok) { setError(r.error || "Something went wrong."); return; }
    setError(""); toast(msg); if (close) setOpenId(null); void load();
  }

  return (
    <section id="crew-challenges" data-tour="crew-challenges" className="scroll-mt-4">
      <SectionHeader title="Challenges" />
      <CrewCard
        left={old.length ? <CrewLink quiet aria-expanded={past} onClick={() => setPast((v) => !v)}>{past ? "Hide past" : `Past (${old.length})`}</CrewLink> : undefined}
        action={friends.length ? <CrewLink onClick={() => onCreate(true)}><Icon name="plus" size={16} /> New challenge</CrewLink> : <CrewLink onClick={onAddFriend}><Icon name="plus" size={16} /> Add a friend first</CrewLink>}>
        {challenges.error && <div className="p-4 pb-0"><Notice>{challenges.error}</Notice></div>}
        {list === null ? <div aria-hidden className="p-4"><div className="skeleton h-10 rounded-[12px]" /></div>
          : rows.length === 0 ? <CrewEmpty moji="trophy" title="Race friends for a few days" body="Everyone chases their own goal, so anyone can win." />
          : (
            <ul className="divide-y divide-line">
              {rows.map((c) => {
                const invited = c.my_status === "invited" && !c.finished;
                return (
                  <li key={c.id}>
                    <button type="button" aria-haspopup="dialog" onClick={() => { setError(""); setOpenId(c.id); }} className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition active:bg-ink/5">
                      <span className="grid w-11 shrink-0 place-items-center"><Moji name={c.finished && myResult(c)?.top ? "crown" : "trophy"} size={30} gray={c.finished && !myResult(c)?.top} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.9375rem] font-semibold">{c.name}</span>
                        <span className="block truncate text-[0.8125rem] text-ink-2">{summary(c, now)}</span>
                      </span>
                      {invited ? <span className="shrink-0 rounded-full bg-hydro px-3.5 py-1.5 text-[0.8125rem] font-semibold text-white">Answer</span> : <Icon name="chevron" size={15} className="shrink-0 text-ink-3" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      </CrewCard>

      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.name ?? ""}>
        {open && <ChallengeDetail c={open} now={now} friendIds={new Set(friends.map((f) => f.id))} error={error} act={act} reload={load} />}
      </Sheet>
      <CreateSheet key={creating ? "open" : "closed"} open={creating} preset={{ picked: friends.length <= 3 ? friends.map((f) => f.id) : [], days: "3" }} friends={friends}
        onClose={() => onCreate(false)} onDone={() => { onCreate(false); toast("Challenge sent"); void load(); }} />
    </section>
  );
}

function ChallengeDetail({ c, now, friendIds, error, act, reload }: {
  c: Challenge; now: number; friendIds: Set<string>; error: string; act: (p: Promise<{ ok: boolean; error?: string }>, msg: string, close: boolean) => void; reload: () => void;
}) {
  // 0110: nobody has scored yet, so no ranks; list by name instead.
  const unranked = c.standings.every((s) => s.status !== "joined" || !s.score);
  const standings = unranked ? [...c.standings].sort((a, b) => a.display_name.localeCompare(b.display_name)) : c.standings;
  const ranks = unranked ? [] : tieRanks(standings.map((s) => (s.status === "joined" ? s.score ?? 0 : null)));
  const leaderScore = c.standings.find((s) => s.status === "joined")?.score;
  const res = myResult(c);
  // The server only cancels when nobody else has joined; otherwise the creator just leaves (0082).
  const cancels = c.is_creator && !c.standings.some((s) => !s.is_me && s.status === "joined");
  return (
    <div className="space-y-4 pb-2">
      <div>
        <p className="text-[0.9375rem] font-semibold">{METRIC_LABEL[c.metric] ?? "Challenge"} · {c.pending ? `${c.days ?? 7} days, not started` : timeLeft(c.ends_at, now)}</p>
        <p className="mt-0.5 text-[0.875rem] text-ink-2">{METRIC_HINT[c.metric]}</p>
      </div>
      {res && (
        <div className="flex items-center gap-3 rounded-[16px] bg-hydro/10 px-4 py-3">
          <p className="min-w-0 flex-1 text-[0.9375rem] font-semibold">{res.line}</p>
          <Rematch c={c} friendIds={friendIds} onDone={reload} />
        </div>
      )}
      {c.pending && c.is_creator && <p className="text-[0.875rem] text-ink-2">{c.standings.some((s) => s.status === "invited") ? "Waiting for a friend to accept. The clock starts then." : "Nobody accepted this one."}</p>}
      <ol className="space-y-2">
        {standings.map((s, i) => (
          <li key={s.id} className={`flex items-center gap-3 rounded-[14px] px-3 py-2 ${s.is_me ? "bg-hydro/10" : "bg-surface-2"}`}>
            {!unranked && <span className={`num min-w-5 text-center font-bold text-ink-3 ${ranks[i].startsWith("T") ? "text-[0.75rem]" : "text-[0.9375rem]"}`}>{ranks[i]}</span>}
            <Avatar name={s.display_name} url={s.avatar_url} size={32} />
            <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{s.display_name}{s.is_me && <span className="text-ink-3"> (you)</span>}</span>
            <span className="num text-[16px] font-bold">
              {s.status !== "joined" ? <span className="text-[0.75rem] font-normal text-ink-3">Invited</span> : c.pending ? <span className="text-[0.75rem] font-normal text-ink-3">Ready</span> : scoreText(c.metric, s.score)}
            </span>
            {c.finished && s.status === "joined" && (s.score ?? 0) > 0 && s.score === leaderScore && <Moji name="crown" size={18} />}
          </li>
        ))}
      </ol>
      {error && <Notice>{error}</Notice>}
      {c.my_status === "invited" && !c.finished ? (
        <div>
          <p className="text-[0.875rem] text-ink-2">{c.creator_name} challenged you. {c.pending ? "It starts when you accept." : "It's already underway."}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => act(respondChallenge(c.id, false), "Declined", true)}>Decline</Button>
            <Button variant="hydro" onClick={() => act(respondChallenge(c.id, true), "Challenge on", false)}>Accept</Button>
          </div>
        </div>
      ) : c.my_status === "joined" && !c.finished ? (
        <button type="button" className="mx-auto block h-11 px-4 text-[0.875rem] font-medium text-ink-3"
          onClick={() => confirm(cancels ? "Cancel this challenge for everyone?" : c.is_creator ? "Leave this challenge? It keeps going for everyone else." : "Leave this challenge?") && act(leaveChallenge(c.id), cancels ? "Challenge canceled" : "Left challenge", true)}>
          {cancels ? "Cancel challenge" : "Leave challenge"}
        </button>
      ) : null}
    </div>
  );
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
