"use client";

import { useCallback, useEffect, useState } from "react";
import { Challenge, createChallenge, Crew, errorText, fetchChallenges, fmtOz, leaveChallenge, respondChallenge } from "@/lib/tally";
import { Avatar, Button, Card, EmptyState, Field, Icon, Notice, Segmented, Sheet, Skeleton, toast } from "@/components/ui";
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

export function ChallengesTab({ friends, onAddFriend }: { friends: Crew["friends"]; onAddFriend?: () => void }) {
  const [list, setList] = useState<Challenge[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState<null | { picked: string[]; days?: string }>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try { setList(await fetchChallenges()); setNow(Date.now()); setError(""); } catch (e) { setError(errorText(e)); setList([]); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
  useEffect(() => { load(); }, [load]);

  async function act(p: Promise<{ ok: boolean; error?: string }>, msg: string) {
    const r = await p;
    if (!r.ok) { setError(r.error || "Something went wrong."); return; }
    toast(msg); load();
  }

  return (
    <div className="mt-5">
      <Button className="w-full" onClick={() => setCreating({ picked: [] })} disabled={friends.length === 0}><Icon name="plus" size={18} /> New challenge</Button>
      {friends.length === 0 && <p className="mt-2 text-center text-[0.8125rem] text-ink-3">Add a friend first to challenge them.</p>}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      {list === null ? (
        <div className="mt-5 space-y-3"><Skeleton className="h-40" /></div>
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
                    <p className="text-[0.8125rem] text-ink-3">{METRIC_LABEL[c.metric] ?? "Challenge"} · {timeLeft(c.ends_at, now)}</p>
                  </div>
                </div>
                {c.my_status === "invited" ? (
                  <div className="mt-4">
                    <p className="text-[0.875rem] text-ink-2">{c.creator_name} invited you.</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="sm" variant="secondary" onClick={() => act(respondChallenge(c.id, false), "Declined")}>Decline</Button>
                      <Button size="sm" onClick={() => act(respondChallenge(c.id, true), "You're in")}>Join</Button>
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
                          {s.status !== "joined" ? <span className="text-[0.75rem] font-normal text-ink-3">Invited</span> : scoreText(c.metric, s.score)}
                        </span>
                        {c.finished && s.status === "joined" && (s.score ?? 0) > 0 && s.score === leaderScore && <Moji name="crown" size={18} />}
                      </li>
                    ))}
                  </ol>
                )}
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
      </div>
    </Sheet>
  );
}
