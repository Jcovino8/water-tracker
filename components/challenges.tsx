"use client";

import { useCallback, useEffect, useState } from "react";
import { Challenge, createChallenge, Crew, errorText, fetchChallenges, fmtOz, leaveChallenge, respondChallenge } from "@/lib/tally";
import { Avatar, Button, Card, EmptyState, Field, Icon, Notice, Segmented, Sheet, Skeleton, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";

function timeLeft(end: string, now: number) {
  const ms = new Date(end).getTime() - now;
  if (ms <= 0) return "Finished";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return d > 0 ? `${d}d ${h}h left` : `${h}h left`;
}

export function ChallengesTab({ friends }: { friends: Crew["friends"] }) {
  const [list, setList] = useState<Challenge[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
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
      <Button className="w-full" onClick={() => setCreating(true)} disabled={friends.length === 0}><Icon name="plus" size={18} /> New challenge</Button>
      {friends.length === 0 && <p className="mt-2 text-center text-[13px] text-ink-3">Add a friend first to challenge them.</p>}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      {list === null ? (
        <div className="mt-5 space-y-3"><Skeleton className="h-40" /></div>
      ) : list.length === 0 ? (
        <Card className="mt-5"><EmptyState moji="trophy" title="No challenges yet" body="Pick a few friends and race to the most ounces or goal days." /></Card>
      ) : (
        <div className="mt-5 space-y-3">
          {list.map((c) => {
            const leader = c.standings.find((s) => s.status === "joined");
            return (
              <Card key={c.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Moji name={c.finished ? "crown" : "trophy"} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[17px] font-semibold">{c.name}</p>
                    <p className="text-[13px] text-ink-3">{c.metric === "oz" ? "Most ounces" : "Most goal days"} · {timeLeft(c.ends_at, now)}</p>
                  </div>
                </div>
                {c.my_status === "invited" ? (
                  <div className="mt-4">
                    <p className="text-[14px] text-ink-2">{c.creator_name} invited you.</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="sm" variant="secondary" onClick={() => act(respondChallenge(c.id, false), "Declined")}>Decline</Button>
                      <Button size="sm" onClick={() => act(respondChallenge(c.id, true), "You're in")}>Join</Button>
                    </div>
                  </div>
                ) : (
                  <ol className="mt-4 space-y-2">
                    {c.standings.map((s, i) => (
                      <li key={s.id} className={`flex items-center gap-3 rounded-[14px] px-3 py-2 ${s.is_me ? "bg-hydro/[0.08]" : "bg-surface-2"}`}>
                        <span className="num w-5 text-center text-[15px] font-bold text-ink-3">{s.status === "joined" ? i + 1 : "–"}</span>
                        <Avatar name={s.display_name} url={s.avatar_url} size={30} />
                        <span className="min-w-0 flex-1 truncate text-[15px]">{s.display_name}{s.is_me && <span className="text-ink-3"> (you)</span>}</span>
                        <span className="num text-[16px] font-bold">
                          {s.status !== "joined" ? <span className="text-[12px] font-normal text-ink-3">Invited</span> : c.metric === "oz" ? `${fmtOz(s.score ?? 0)} oz` : `${s.score ?? 0} d`}
                        </span>
                        {c.finished && leader?.id === s.id && <Moji name="crown" size={18} />}
                      </li>
                    ))}
                  </ol>
                )}
                {c.my_status === "joined" && !c.finished && (
                  <button type="button" className="mt-3 text-[13px] text-ink-3 hover:text-bad"
                    onClick={() => confirm(c.is_creator ? "Cancel this challenge for everyone?" : "Leave this challenge?") && act(leaveChallenge(c.id), c.is_creator ? "Challenge canceled" : "Left challenge")}>
                    {c.is_creator ? "Cancel challenge" : "Leave"}
                  </button>
                )}
              </Card>
            );
          })}
        </div>
      )}
      <CreateSheet open={creating} friends={friends} onClose={() => setCreating(false)} onDone={() => { setCreating(false); toast("Challenge sent"); load(); }} />
    </div>
  );
}

function CreateSheet({ open, friends, onClose, onDone }: { open: boolean; friends: Crew["friends"]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("Hydration showdown");
  const [metric, setMetric] = useState<Challenge["metric"]>("oz");
  const [days, setDays] = useState("7");
  const [picked, setPicked] = useState<string[]>([]);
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
        <Segmented value={metric} onChange={setMetric} options={[{ value: "oz", label: "Most ounces" }, { value: "goal_days", label: "Goal days" }]} />
        <Segmented value={days} onChange={setDays} options={["3", "7", "14", "30"].map((d) => ({ value: d, label: `${d} days` }))} />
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
