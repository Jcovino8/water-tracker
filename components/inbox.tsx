"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ComponentProps, useEffect, useState } from "react";
import { closeInbox, dropRequest, loadInbox, onRequestArrive, openInbox, useInbox, type InboxItem } from "@/lib/inbox";
import { respondChallenge, respondFriendRequest } from "@/lib/tally";
import { respondGroupInvite } from "@/lib/groups";
import { Avatar, Button, Icon, haptic, PageHeader, Sheet, Skeleton, toast } from "@/components/ui";

/** Every notification reads the same way: one bold subject, then one line of content. */
function line(i: InboxItem): { title: string; body: string } {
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

/** One line that names who is asking and for what: the Home row and the arrival banner. */
function requestText(i: InboxItem) {
  const who = i.actor?.name ?? "Someone";
  return i.kind === "challenge_invite" ? `${who} challenged you` : line(i).body;
}

/** `wrap` lets requests that need an answer show their full text; everything else stays on one line. */
function NotiText({ i, wrap }: { i: InboxItem; wrap?: boolean }) {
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

/** Page header with the notification bell always in the top right corner. */
export function AppHeader({ right, ...rest }: ComponentProps<typeof PageHeader>) {
  return <PageHeader {...rest} right={<div className="flex shrink-0 items-center gap-2">{right}<NotificationBell /></div>} />;
}

/** Small count for requests waiting on an answer; a plain dot when there are only updates. */
export function InboxBadge({ count, dot, className }: { count: number; dot: boolean; className: string }) {
  if (count > 0) return <span aria-hidden className={`num absolute grid h-[18px] min-w-[18px] place-items-center rounded-full bg-hydro px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white ${className}`}>{count > 9 ? "9+" : count}</span>;
  return dot ? <span aria-hidden className={`absolute h-2.5 w-2.5 rounded-full bg-hydro ring-2 ring-white ${className}`} /> : null;
}

const waiting = (n: number) => `${n} ${n === 1 ? "request" : "requests"} waiting`;

export function NotificationBell({ className = "bg-surface-2" }: { className?: string }) {
  const { requests, updates } = useInbox();
  const label = ["Notifications", requests.length ? waiting(requests.length) : "", updates ? `${updates} new` : ""].filter(Boolean).join(", ");
  return (
    <button type="button" onClick={openInbox} aria-label={label}
      className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full active:scale-95 ${className}`}>
      <Icon name="bell" size={18} />
      <InboxBadge count={requests.length} dot={updates > 0} className={requests.length ? "-right-1 -top-1" : "right-2 top-2"} />
    </button>
  );
}

/** Home: one quiet row while a request is waiting. It goes away once every request is answered. */
export function RequestsRow() {
  const { requests } = useInbox();
  const first = requests[0];
  if (!first) return null;
  return (
    <button type="button" onClick={openInbox} className="mt-2 flex w-full items-center gap-3 rounded-[20px] border border-hydro/40 bg-hydro/[0.06] px-3 py-2.5 text-left transition active:scale-[0.99]">
      <Avatar name={first.actor?.name ?? "?"} url={first.actor?.avatar_url} size={32} />
      <span className="min-w-0 flex-1 truncate text-[0.875rem] font-semibold">{requests.length > 1 ? waiting(requests.length) : requestText(first)}</span>
      <Icon name="chevron" size={15} className="shrink-0 text-ink-3" />
    </button>
  );
}

/** The inbox itself, mounted once per page tree. It also announces requests that arrive while you're using the app. */
export function InboxSheet() {
  const router = useRouter();
  const { items, requests, open, failed } = useInbox();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => onRequestArrive((fresh) => {
    haptic();
    // At the top of Home the row is already in view.
    if (window.location.pathname === "/" && window.scrollY < 80) return;
    toast(fresh.length > 1 ? `${fresh.length} new requests` : requestText(fresh[0]), { bell: true, ms: 6000, action: { label: "View", onPress: openInbox } });
  }), []);

  const respond = async (i: InboxItem, accept: boolean) => {
    setBusy(i.ref);
    const r = i.kind === "friend_request" ? await respondFriendRequest(i.ref, accept)
      : i.kind === "group_invite" ? await respondGroupInvite(i.ref, accept)
      : await respondChallenge(i.ref, accept);
    setBusy(null);
    if (!r.ok) { toast(r.error ?? "Something went wrong."); void loadInbox(); return; } // it may have been withdrawn
    dropRequest(i);
    void loadInbox();
    if (accept && i.kind === "group_invite" && "group_id" in r && r.group_id) { closeInbox(); router.push(`/groups/${r.group_id}`); }
    else if (accept && i.kind === "challenge_invite") { closeInbox(); toast("Challenge on"); router.push("/social?tab=challenges"); }
    else toast(accept ? "Accepted" : "Declined");
  };

  const go = (i: InboxItem) => {
    const href = i.url ?? (i.actor && (i.kind === "friend_accepted" || i.kind === "cheer" || i.kind === "nudge") ? `/friends/${i.actor.id}` : null);
    if (!href) return;
    closeInbox();
    router.push(href);
  };

  const rest = items?.filter((i) => !i.actionable) ?? [];

  return (
    <Sheet open={open} onClose={closeInbox} title="Notifications">
      {!items && (failed
        ? <p className="py-10 text-center text-[0.9375rem] text-ink-3">Couldn&apos;t load notifications. <button type="button" className="font-semibold text-hydro" onClick={openInbox}>Try again</button></p>
        : <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>)}
      {items && items.length === 0 && <p className="py-10 text-center text-[0.9375rem] text-ink-3">Nothing new. Friend requests and group updates show up here.</p>}
      {requests.length > 0 && (
        <ul className="mb-4 space-y-2">
          {requests.map((i) => (
            <li key={i.kind + i.ref} className="rounded-[16px] border border-line bg-surface-2/50 p-3">
              <div className="flex items-center gap-3">
                {i.actor ? <Link href={`/friends/${i.actor.id}`} onClick={closeInbox} aria-label={`View ${i.actor.name}`}><Avatar name={i.actor.name} url={i.actor.avatar_url} size={36} /></Link> : <Avatar name="?" size={36} />}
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
  );
}
