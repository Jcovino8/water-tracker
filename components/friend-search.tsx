"use client";

// Add friends by searching names or usernames (partial and fuzzy matches), with suggestions.
import { useEffect, useRef, useState } from "react";
import { fetchProfile, searchPeople, sendFriendRequestTo, type PersonResult } from "@/lib/tally";
import { useBlocked } from "@/lib/blocks";
import { nativeShare } from "@/lib/native";
import { Avatar, Icon, Sheet, Skeleton, haptic, toast } from "@/components/ui";

export function FriendSearchSheet({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PersonResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const seq = useRef(0);
  const blocked = useBlocked();

  useEffect(() => {
    if (!open) return;
    fetchProfile().then((p) => setMe(p.username ?? null)).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length === 1) return;
    const id = ++seq.current;
    const t = setTimeout(() => {
      searchPeople(term).then((r) => { if (id === seq.current) setResults(r); }).catch(() => { if (id === seq.current) setResults([]); });
    }, term ? 220 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  function close() { setQ(""); setResults(null); onClose(); }

  async function add(p: PersonResult) {
    setBusy(p.id);
    const r = await sendFriendRequestTo(p.id); // accepts automatically if they already asked you
    setBusy(null);
    if (!r.ok) return toast(r.error || "Couldn't send request.");
    haptic([10, 40, 14]);
    const accepted = p.relation === "received" || r.status === "accepted";
    toast(accepted ? `You and ${p.display_name.split(" ")[0]} are now friends` : `Request sent to ${p.display_name.split(" ")[0]}`);
    setResults((list) => list?.map((x) => (x.id === p.id ? { ...x, relation: accepted ? "friend" : "sent" } : x)) ?? null);
    onChanged();
  }

  async function invite() {
    const url = typeof window !== "undefined" ? window.location.origin : "";
    const text = me ? `Add me on Fathom, I'm @${me}` : "Join me on Fathom";
    if (await nativeShare({ title: "Fathom", text, url })) return; // iOS app: native share sheet
    try {
      if (navigator.share) await navigator.share({ title: "Fathom", text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast("Invite copied"); }
    } catch (e) { if ((e as Error)?.name !== "AbortError") toast(me ? `Couldn't share. Your username is @${me}` : "Couldn't share right now."); }
  }

  const term = q.trim();
  const shown = results?.filter((x) => !blocked.has(x.id)) ?? null;
  const isMe = !!me && term.replace(/^@/, "").toLowerCase() === me.toLowerCase();
  return (
    <Sheet open={open} onClose={close} title="Add friends">
      <div className="space-y-4">
        <label className="flex h-12 items-center gap-2.5 rounded-[14px] border border-line bg-surface-2 px-3.5 focus-within:border-hydro/60">
          <Icon name="user" size={18} className="text-ink-3" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} placeholder="Search by name or username"
            autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" aria-label="Search people"
            className="min-w-0 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-ink-3" />
          {q && <button type="button" aria-label="Clear" onClick={() => setQ("")} className="text-ink-3"><Icon name="close" size={16} /></button>}
        </label>

        <p className="caps text-[0.6875rem] text-ink-3">{term.length >= 2 ? "Results" : "People you may know"}</p>
        {shown === null ? (
          <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : shown.length === 0 ? (
          <p className="rounded-[16px] border border-dashed border-line px-4 py-5 text-center text-[0.875rem] text-ink-3 [overflow-wrap:anywhere]">
            {isMe ? `That's you. Share @${me} so friends can find you.` : term.length >= 2 ? `No one matches "${term}". Try part of their name, or send them an invite.` : "Suggestions show up once you join groups or have friends on Fathom."}
          </p>
        ) : (
          <ul className="max-h-[46dvh] space-y-1 overflow-y-auto">
            {shown.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-[16px] px-1 py-2">
                <Avatar name={p.display_name} url={p.avatar_url} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-semibold">{p.display_name}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">
                    {p.username ? `@${p.username}` : "No username yet"}{p.mutual > 0 ? ` · ${p.mutual} mutual` : p.group_name ? ` · in ${p.group_name}` : ""}
                  </span>
                </span>
                <RelationButton p={p} busy={busy === p.id} onAdd={() => add(p)} />
              </li>
            ))}
          </ul>
        )}

        <button type="button" onClick={invite} className="flex w-full items-center gap-3 rounded-[16px] border border-line bg-surface px-4 py-3.5 text-left active:scale-[0.99]">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-hydro/15 text-hydro"><Icon name="mail" size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] font-semibold">Invite a friend</span>
            <span className="block truncate text-[0.8125rem] text-ink-3">{me ? `Share a link with your username @${me}` : "Share a link to Fathom"}</span>
          </span>
          <Icon name="chevron" size={16} className="text-ink-3" />
        </button>
      </div>
    </Sheet>
  );
}

function RelationButton({ p, busy, onAdd }: { p: PersonResult; busy: boolean; onAdd: () => void }) {
  if (p.relation === "friend") return <span className="flex items-center gap-1 text-[0.8125rem] font-semibold text-good"><Icon name="check" size={14} /> Friends</span>;
  if (p.relation === "sent") return <span className="text-[0.8125rem] font-semibold text-ink-3">Requested</span>;
  return (
    <button type="button" disabled={busy} onClick={onAdd}
      className={`h-9 shrink-0 rounded-full px-4 text-[0.8125rem] font-bold active:scale-95 disabled:opacity-60 ${p.relation === "received" ? "bg-good text-white" : "bg-hydro text-white"}`}>
      {busy ? "…" : p.relation === "received" ? "Accept" : "Add"}
    </button>
  );
}
