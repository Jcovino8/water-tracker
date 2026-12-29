"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ComponentProps, useCallback, useEffect, useState } from "react";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { respondChallenge, respondFriendRequest } from "@/lib/tally";
import { respondGroupInvite } from "@/lib/groups";
import { Avatar, Button, Icon, PageHeader, Sheet, toast } from "@/components/ui";

type Item = {
  kind: string; ref: string; title: string | null; body: string | null; url: string | null; at: string;
  actionable: boolean; unread: boolean; actor: { id: string; name: string; avatar_url: string | null } | null;
};

/** Every notification reads the same way: one bold subject, then one line of content. */
function line(i: Item): { title: string; body: string } {
  const who = i.actor?.name ?? "Someone";
  switch (i.kind) {
    case "friend_request": return { title: "New friend request", body: `${who} wants to be friends` };
    case "friend_accepted": return { title: "Friend request accepted", body: `You and ${who} are now friends` };
    case "group_invite": return { title: "Group invite", body: `${who} invited you to ${i.title ?? "a group"}` };
    case "group_message": return { title: i.title ?? "Group chat", body: i.body ?? "" };
    case "challenge_invite": return { title: "New challenge", body: `${who} · ${i.title ?? "Challenge"}` };
    case "challenge_accepted": return { title: "Challenge accepted", body: `${who} · ${i.body ?? "Challenge"}` };
    default: return { title: i.title ?? "Update", body: i.body ?? "" };
  }
}

/** `wrap` lets requests that need an answer show their full text; everything else stays on one line. */
function NotiText({ i, wrap }: { i: Item; wrap?: boolean }) {
  const { title, body } = line(i);
  return (
    <span className="block min-w-0 flex-1">
      <span className="block truncate text-[0.9375rem] font-semibold leading-snug">{title}</span>
      {body && <span className={`mt-0.5 block text-[0.8125rem] leading-snug text-ink-2 ${wrap ? "break-words" : "truncate"}`}>{body}</span>}
    </span>
  );
}

function ago(at: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/** Last inbox we loaded, so the bell doesn't blink as each page mounts its own. Sign-out reloads the app, which clears it. */
const mem: { items: Item[] | null; unread: number } = { items: null, unread: 0 };

/** Page header with the notification bell always in the top right corner. */
export function AppHeader({ right, ...rest }: ComponentProps<typeof PageHeader>) {
  return <PageHeader {...rest} right={<div className="flex shrink-0 items-center gap-2">{right}<NotificationBell /></div>} />;
}

export function NotificationBell({ className = "bg-surface-2" }: { className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(mem.items);
  const [unread, setUnread] = useState(mem.unread);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await sb.rpc("get_inbox");
    if (!data) return;
    mem.items = data.items as Item[]; mem.unread = data.unread as number;
    setItems(mem.items);
    setUnread(mem.unread);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  const show = () => {
    setOpen(true);
    load();
    if (unread > 0) { setUnread(0); mem.unread = 0; sb.rpc("mark_inbox_seen").then(() => {}); }
  };

  const respond = async (i: Item, accept: boolean) => {
    setBusy(i.ref);
    const r = i.kind === "friend_request" ? await respondFriendRequest(i.ref, accept)
      : i.kind === "group_invite" ? await respondGroupInvite(i.ref, accept)
      : await respondChallenge(i.ref, accept);
    setBusy(null);
    if (!r.ok) { toast(r.error ?? "Something went wrong."); return; }
    setItems((xs) => xs?.filter((x) => x.ref !== i.ref) ?? null);
    if (accept && i.kind === "group_invite" && "group_id" in r && r.group_id) { setOpen(false); router.push(`/groups/${r.group_id}`); }
    else if (accept && i.kind === "challenge_invite") { setOpen(false); toast("Challenge on"); router.push("/social?tab=challenges"); }
    else toast(accept ? "Accepted" : "Declined");
  };

  const go = (i: Item) => {
    const href = i.url ?? (i.actor && (i.kind === "friend_accepted" || i.kind === "cheer" || i.kind === "nudge") ? `/friends/${i.actor.id}` : null);
    if (!href) return;
    setOpen(false);
    router.push(href);
  };

  const pending = items?.filter((i) => i.actionable) ?? [];
  const rest = items?.filter((i) => !i.actionable) ?? [];

  return (
    <>
      <button type="button" onClick={show} aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full active:scale-95 ${className}`}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-surface-2 bg-hydro" />}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Notifications">
        {items && items.length === 0 && <p className="py-10 text-center text-[0.9375rem] text-ink-3">Nothing new. Friend requests and group updates show up here.</p>}
        {pending.length > 0 && (
          <ul className="mb-4 space-y-2">
            {pending.map((i) => (
              <li key={i.kind + i.ref} className="rounded-[16px] border border-line bg-surface-2/50 p-3">
                <div className="flex items-center gap-3">
                  {i.actor ? <Link href={`/friends/${i.actor.id}`} onClick={() => setOpen(false)} aria-label={`View ${i.actor.name}`}><Avatar name={i.actor.name} url={i.actor.avatar_url} size={36} /></Link> : <Avatar name="?" size={36} />}
                  <NotiText i={i} wrap />
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="hydro" className="flex-1" loading={busy === i.ref} onClick={() => respond(i, true)}>Accept</Button>
                  <Button size="sm" variant="secondary" className="flex-1" disabled={busy === i.ref} onClick={() => respond(i, false)}>Decline</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {rest.length > 0 && (
          <ul className="divide-y divide-line">
            {rest.map((i) => (
              <li key={i.kind + i.ref}>
                <button type="button" onClick={() => go(i)} className="flex w-full items-center gap-3 py-3 text-left">
                  {i.actor ? <Avatar name={i.actor.name} url={i.actor.avatar_url} size={36} /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2"><Icon name="bell" size={16} /></span>}
                  <NotiText i={i} />
                  <span className="flex shrink-0 items-center gap-1.5 text-[0.75rem] text-ink-3">{i.unread && <span className="h-2 w-2 rounded-full bg-hydro" />}{ago(i.at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}
