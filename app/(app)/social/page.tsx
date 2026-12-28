"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createGroup, Crew, errorText, fetchCrew, fmtOz, joinGroup, leaveGroup, removeFriendship, respondFriendRequest, sendFriendRequest,
} from "@/lib/tally";
import { Avatar, Button, Card, Dial, EmptyState, Field, Icon, IconButton, Label, Notice, PageHeader, SectionHeader, Segmented, Sheet, Skeleton, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";
import { ChallengesTab } from "@/components/challenges";
import { ShareButton } from "@/components/share-card";
import { nudgeFriend } from "@/lib/tally";

type Tab = "board" | "friends" | "groups" | "challenges";
type Period = "1" | "7" | "30";

export default function CrewPage() {
  const [tab, setTab] = useState<Tab>("board");
  const [period, setPeriod] = useState<Period>("1");
  const [scope, setScope] = useState<string | null>(null);
  const [crew, setCrew] = useState<Crew | null>(null);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<null | "add" | "create" | "join" | { group: Crew["groups"][number] }>(null);

  const load = useCallback(async () => {
    try {
      setCrew(await fetchCrew(Number(period), scope));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [period, scope]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- refetch when filters change
  useEffect(() => { load(); }, [load]);

  async function act(p: Promise<{ ok: boolean; error?: string }>, success: string) {
    const r = await p;
    if (!r.ok) { setError(r.error || "Something went wrong."); return false; }
    toast(success);
    await load();
    return true;
  }

  const incoming = crew?.incoming.length ?? 0;

  return (
    <div>
      <PageHeader title="Crew" subtitle="Friends & groups" right={<div className="flex gap-2"><ShareButton /><IconButton name="plus" label="Add friend" onClick={() => setSheet("add")} /></div>} />
      <Segmented className="mt-3" value={tab} onChange={setTab} options={[{ value: "board", label: "Board" }, { value: "friends", label: incoming ? `Friends · ${incoming}` : "Friends" }, { value: "groups", label: "Groups" }, { value: "challenges", label: "Challenges" }]} />
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}

      {!crew ? (
        <div className="mt-5 space-y-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
      ) : tab === "board" ? (
        <>
          <div className="mt-5 flex items-center gap-2">
            <div className="no-scrollbar flex flex-1 gap-2 overflow-x-auto">
              <ScopeChip active={scope === null} onClick={() => setScope(null)}>Friends</ScopeChip>
              {crew.groups.map((g) => <ScopeChip key={g.id} active={scope === g.id} onClick={() => setScope(g.id)}>{g.name}</ScopeChip>)}
            </div>
          </div>
          <Segmented className="mt-3" value={period} onChange={setPeriod} options={[{ value: "1", label: "Today" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }]} />

          {crew.leaderboard.length <= 1 && scope === null ? (
            <Card className="mt-5">
              <EmptyState moji="crew" title="Hydration is better with friends" body="Add friends by username to see who's winning today." action={<Button onClick={() => setSheet("add")}>Add a friend</Button>} />
            </Card>
          ) : null}

          <ol className="mt-5 space-y-2">
            {crew.leaderboard.map((p, i) => (
              <li key={p.id} className={`flex items-center gap-3 rounded-[20px] border px-4 py-3 ${p.is_me ? "border-hydro/40 bg-hydro/[0.06]" : "border-line bg-surface"}`}>
                {i === 0 && p.pct != null && crew.leaderboard.length > 1 ? <Moji name="crown" size={26} title="Leader" /> : <span className="num w-[26px] text-center text-[20px] font-bold text-ink-3">{p.pct == null ? "–" : i + 1}</span>}
                <Avatar name={p.display_name} url={p.avatar_url} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{p.display_name}{p.is_me && <span className="ml-1.5 text-ink-3">(you)</span>}</span>
                  <span className="block truncate text-[13px] text-ink-3">{p.oz == null ? "Totals hidden" : `${fmtOz(p.oz)} oz · @${p.username}`}</span>
                </span>
                {p.pct != null && (
                  <Dial value={p.pct / 100} size={46} stroke={5} color={p.pct >= 100 ? "var(--good)" : "var(--hydro)"}>
                    <span className="num text-[13px] font-bold">{p.pct}%</span>
                  </Dial>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : tab === "challenges" ? (
        <ChallengesTab friends={crew.friends} />
      ) : tab === "friends" ? (
        <>
          {crew.incoming.length > 0 && (
            <>
              <SectionHeader title="Requests" />
              <div className="space-y-2">
                {crew.incoming.map((r) => (
                  <Card key={r.friendship_id} className="flex items-center gap-3 p-3 pl-4">
                    <Avatar name={r.display_name} url={r.avatar_url} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.display_name}</span><span className="block truncate text-[13px] text-ink-3">@{r.username}</span></span>
                    <Button size="sm" variant="secondary" onClick={() => act(respondFriendRequest(r.friendship_id, false), "Request declined")}>Decline</Button>
                    <Button size="sm" onClick={() => act(respondFriendRequest(r.friendship_id, true), `You and ${r.display_name} are friends`)}>Accept</Button>
                  </Card>
                ))}
              </div>
            </>
          )}
          <SectionHeader title={`Friends · ${crew.friends.length}`} action={<button type="button" onClick={() => setSheet("add")} className="caps text-[11px] text-hydro">Add</button>} />
          {crew.friends.length === 0 ? (
            <Card><EmptyState moji="crew" title="No friends yet" body="Share your username or add someone by theirs." action={<Button onClick={() => setSheet("add")}>Add a friend</Button>} /></Card>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
              {crew.friends.map((f) => (
                <div key={f.friendship_id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={f.display_name} url={f.avatar_url} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{f.display_name}</span><span className="block truncate text-[13px] text-ink-3">@{f.username}</span></span>
                  <button type="button" className="mr-3 rounded-full bg-hydro/15 px-3 py-1.5 text-[13px] font-semibold text-hydro" onClick={async () => { const r = await nudgeFriend(f.id); if (r.ok) toast(`Nudged ${f.display_name}`); else setError(r.error || "Couldn't nudge."); }}>Nudge</button>
                  <button type="button" className="text-[13px] text-ink-3 hover:text-bad" onClick={() => confirm(`Remove ${f.display_name}?`) && act(removeFriendship(f.friendship_id), "Friend removed")}>Remove</button>
                </div>
              ))}
            </div>
          )}
          {crew.outgoing.length > 0 && (
            <>
              <SectionHeader title="Sent" />
              <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
                {crew.outgoing.map((f) => (
                  <div key={f.friendship_id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={f.display_name} url={f.avatar_url} size={36} />
                    <span className="min-w-0 flex-1 truncate text-[15px]">@{f.username}</span>
                    <button type="button" className="text-[13px] text-ink-3" onClick={() => act(removeFriendship(f.friendship_id), "Request canceled")}>Cancel</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button variant="primary" onClick={() => setSheet("create")}><Icon name="plus" size={18} /> New group</Button>
            <Button variant="secondary" onClick={() => setSheet("join")}>Join with code</Button>
          </div>
          {crew.groups.length === 0 ? (
            <Card className="mt-5"><EmptyState moji="crew" title="No groups yet" body="Start one for your team, office, or family and compete on a shared leaderboard." /></Card>
          ) : (
            <div className="mt-5 space-y-2">
              {crew.groups.map((g) => (
                <Card key={g.id} className="p-4" onClick={() => setSheet({ group: g })}>
                  <div className="flex items-center gap-3">
                    <span className="num grid h-11 w-11 place-items-center rounded-[12px] bg-hydro/15 text-[18px] font-bold text-hydro">{g.name.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold">{g.name}</span>
                      <span className="block text-[13px] text-ink-3">{g.member_count} {g.member_count === 1 ? "member" : "members"}{g.is_owner ? " · Owner" : ""}</span>
                    </span>
                    <Icon name="chevron" size={16} className="text-ink-3" />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      <AddFriendSheet open={sheet === "add"} onClose={() => setSheet(null)} onSend={async (u) => {
        const r = await sendFriendRequest(u);
        if (!r.ok) return r.error || "Couldn't send request.";
        toast(r.status === "accepted" ? "You're now friends" : "Request sent");
        await load();
        return null;
      }} />

      <FormSheet open={sheet === "create"} onClose={() => setSheet(null)} title="New group" label="Group name" placeholder="e.g. Office Hydration League" cta="Create group" maxLength={40}
        onSubmit={async (v) => { const r = await createGroup(v); if (!r.ok) return r.error || "Couldn't create group."; toast(`Created · code ${r.join_code}`); await load(); setTab("groups"); return null; }} />

      <FormSheet open={sheet === "join"} onClose={() => setSheet(null)} title="Join a group" label="Invite code" placeholder="8-character code" cta="Join" maxLength={8} upper
        onSubmit={async (v) => { const r = await joinGroup(v); if (!r.ok) return r.error || "Couldn't join."; toast(`Joined ${r.name}`); await load(); return null; }} />

      <Sheet open={typeof sheet === "object" && sheet !== null} onClose={() => setSheet(null)} title={typeof sheet === "object" && sheet ? sheet.group.name : ""}>
        {typeof sheet === "object" && sheet && (
          <div className="space-y-4">
            {sheet.group.description && <p className="text-[15px] text-ink-2">{sheet.group.description}</p>}
            <div className="rounded-[20px] bg-surface-2 p-5 text-center">
              <Label>Invite code</Label>
              <p className="num mt-2 text-[40px] font-bold tracking-[0.2em]">{sheet.group.join_code}</p>
              <Button size="sm" variant="secondary" className="mt-3" onClick={async () => {
                const text = `Join my Tally group "${sheet.group.name}" with code ${sheet.group.join_code}`;
                if (navigator.share) await navigator.share({ text }).catch(() => {});
                else { await navigator.clipboard.writeText(sheet.group.join_code); toast("Code copied"); }
              }}><Icon name="copy" size={16} /> Share code</Button>
            </div>
            <Button size="lg" className="w-full" onClick={() => { setScope(sheet.group.id); setTab("board"); setSheet(null); }}>View leaderboard</Button>
            <Button size="lg" variant="danger" className="w-full" onClick={async () => {
              if (!confirm(sheet.group.is_owner ? "Delete this group for everyone?" : "Leave this group?")) return;
              if (await act(leaveGroup(sheet.group.id), sheet.group.is_owner ? "Group deleted" : "Left group")) { if (scope === sheet.group.id) setScope(null); setSheet(null); }
            }}>{sheet.group.is_owner ? "Delete group" : "Leave group"}</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function ScopeChip({ children, active, onClick }: { children: React.ReactNode; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${active ? "border-hydro bg-hydro/15 text-hydro" : "border-line text-ink-2"}`}>{children}</button>
  );
}

function AddFriendSheet({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (u: string) => Promise<string | null> }) {
  return (
    <FormSheet open={open} onClose={onClose} title="Add friend" label="Username" placeholder="their_username" cta="Send request" maxLength={24}
      normalize={(v) => v.toLowerCase().replace(/[^a-z0-9_]/g, "")} onSubmit={onSend} />
  );
}

function FormSheet({ open, onClose, title, label, placeholder, cta, maxLength, onSubmit, upper, normalize }: {
  open: boolean; onClose: () => void; title: string; label: string; placeholder: string; cta: string; maxLength: number;
  onSubmit: (v: string) => Promise<string | null>; upper?: boolean; normalize?: (v: string) => string;
}) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={() => { setValue(""); setErr(""); onClose(); }} title={title}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setErr("");
        const r = await onSubmit(value.trim());
        setBusy(false);
        if (r) setErr(r); else { setValue(""); onClose(); }
      }}>
        <Field label={label} placeholder={placeholder} value={value} maxLength={maxLength} autoFocus autoCapitalize="off" autoCorrect="off" error={err}
          onChange={(e) => setValue(normalize ? normalize(e.target.value) : upper ? e.target.value.toUpperCase() : e.target.value)} />
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={value.trim().length < 2}>{cta}</Button>
      </form>
    </Sheet>
  );
}
