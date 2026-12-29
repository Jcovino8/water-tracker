"use client";

import { useCallback, useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { errorText } from "@/lib/tally";
import { Avatar, Button, Card, EmptyState, Label, Notice, Segmented, Skeleton, toast } from "@/components/ui";
import { useCachedState } from "@/lib/view-cache";

type Action = "dismiss" | "remove_message" | "clear_profile" | "suspend_user" | "unsuspend_user" | "remove_group_photo";

type ModReport = {
  id: string;
  kind: "user" | "message" | "coach" | "bug" | "other";
  reason: string;
  details: string | null;
  context: Record<string, unknown>;
  status: string;
  action: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_id: string | null;
  target_user: { id: string; display_name: string | null; username: string | null; bio: string | null; avatar_url: string | null; suspended: boolean } | null;
  message: { id: string; body: string | null; group_id: string; created_at: string } | null;
  group: { id: string; name: string; photo_url: string | null } | null;
};

const KIND_LABEL: Record<ModReport["kind"], string> = { user: "Profile", message: "Group message", coach: "Fathom reply", bug: "Problem", other: "Other" };
const ACTION_LABEL: Record<string, string> = {
  dismiss: "Dismissed", remove_message: "Message removed", clear_profile: "Profile cleared",
  suspend_user: "User suspended", unsuspend_user: "Suspension lifted", remove_group_photo: "Group photo removed",
};
const CONFIRM: Partial<Record<Action, string>> = {
  remove_message: "Delete this message for everyone in the group?",
  clear_profile: "Clear this person's name, bio and photo?",
  suspend_user: "Suspend this person? They won't be able to post, add friends, invite or edit their profile.",
  remove_group_photo: "Remove this group's photo?",
};

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Report queue for moderators: shown in a sheet from Profile and on /moderation (where report notifications open). */
export function ModerationPanel() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  // One result per queue, kept across visits so opening it or switching queues doesn't blink.
  const [lists, setLists] = useCachedState<Partial<Record<"open" | "closed", ModReport[]>>>("mod.lists", {});
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const reports = lists[tab];

  const load = useCallback(async (status: "open" | "closed") => {
    setError("");
    const { data, error } = await browserSupabase.rpc("mod_list_reports", { p_status: status });
    if (error) { setError(errorText(error)); setLists((l) => ({ ...l, [status]: l[status] ?? [] })); return; }
    setLists((l) => ({ ...l, [status]: (data ?? []) as ModReport[] }));
  }, [setLists]);

  useEffect(() => {
    browserSupabase.rpc("am_i_moderator").then(({ data, error }) => {
      if (error) { setError(errorText(error)); setAllowed(false); return; }
      setAllowed(!!data);
      if (data) load("open");
    });
  }, [load]);

  async function act(r: ModReport, action: Action) {
    const q = CONFIRM[action];
    if (q && !window.confirm(q)) return;
    setBusy(`${r.id}:${action}`);
    const { data, error } = await browserSupabase.rpc("mod_resolve_report", { p_id: r.id, p_action: action });
    setBusy("");
    const res = data as { ok: boolean; error?: string } | null;
    if (error || !res?.ok) { setError(error ? errorText(error) : res?.error ?? "That didn't work. Try again."); return; }
    toast(ACTION_LABEL[action]);
    load(tab);
  }

  if (allowed === false) {
    return (
      <div>
        {error && <div className="mb-3"><Notice>{error}</Notice></div>}
        <Card><EmptyState moji="shield" title="Moderators only" body="This is for the Fathom team that reviews reports." /></Card>
      </div>
    );
  }

  return (
    <div className="min-h-[60dvh]">
      <p className="text-[0.875rem] text-ink-2">Reports are reviewed within 24 hours.</p>
      <Segmented kind="tabs" label="Report queue" className="mt-4" value={tab} onChange={(v) => { setTab(v); load(v); }}
        options={[{ value: "open", label: "Open" }, { value: "closed", label: "Resolved" }]} />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}

      {!reports ? (
        <div className="mt-4 space-y-3"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      ) : reports.length === 0 ? (
        <Card className="mt-4">
          <EmptyState moji={tab === "open" ? "check" : "calendar"} title={tab === "open" ? "No open reports" : "Nothing resolved yet"}
            body={tab === "open" ? "New reports show up here and send you a notification." : "Reports you act on or dismiss are kept here."} />
        </Card>
      ) : (
        <div className="mt-4 space-y-3">
          {reports.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <Label>{KIND_LABEL[r.kind] ?? r.kind}</Label>
                <span className="text-[0.8125rem] text-ink-3">{ago(r.created_at)}</span>
              </div>
              <p className="mt-1 text-[1.0625rem] font-semibold">{r.reason}</p>
              {r.details && <p className="mt-1 whitespace-pre-wrap break-words text-[0.875rem] text-ink-2">{r.details}</p>}

              {r.message ? (
                <div className="mt-3 rounded-[14px] bg-surface-2 px-3.5 py-2.5">
                  <p className="text-[0.75rem] text-ink-3">{r.group ? `In ${r.group.name}` : "Group message"}</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[0.9375rem]">{r.message.body}</p>
                </div>
              ) : r.kind === "message" ? (
                <p className="mt-3 text-[0.8125rem] text-ink-3">The message has been deleted.</p>
              ) : null}

              {r.group && !r.message && (
                <div className="mt-3 flex items-center gap-3 rounded-[14px] bg-surface-2 px-3.5 py-2.5">
                  <Avatar name={r.group.name} url={r.group.photo_url} size={36} />
                  <p className="min-w-0 truncate text-[0.9375rem] font-medium">{r.group.name}</p>
                </div>
              )}

              {r.target_user && (
                <div className="mt-3 flex items-start gap-3">
                  <Avatar name={r.target_user.display_name ?? "?"} url={r.target_user.avatar_url} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.9375rem] font-medium">
                      {r.target_user.display_name ?? "No name"}
                      {r.target_user.username && <span className="text-ink-3"> @{r.target_user.username}</span>}
                    </p>
                    {r.target_user.bio ? <p className="line-clamp-3 break-words text-[0.8125rem] text-ink-2">{r.target_user.bio}</p> : <p className="text-[0.8125rem] text-ink-3">No bio</p>}
                    {r.target_user.suspended && <p className="mt-1 text-[0.8125rem] font-semibold text-bad">Suspended</p>}
                  </div>
                </div>
              )}

              {tab === "open" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.message && <Btn r={r} a="remove_message" busy={busy} act={act} danger>Remove message</Btn>}
                  {r.target_user && <Btn r={r} a="clear_profile" busy={busy} act={act}>Clear profile</Btn>}
                  {r.group?.photo_url && <Btn r={r} a="remove_group_photo" busy={busy} act={act}>Remove group photo</Btn>}
                  {r.target_user && !r.target_user.suspended && <Btn r={r} a="suspend_user" busy={busy} act={act} danger>Suspend</Btn>}
                  <Btn r={r} a="dismiss" busy={busy} act={act}>Dismiss</Btn>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.8125rem] text-ink-2">
                    {(r.action ?? r.status).split(",").map((a) => ACTION_LABEL[a] ?? a).join(" · ")}
                    {r.resolved_at && <span className="text-ink-3"> · {ago(r.resolved_at)}</span>}
                  </p>
                  {r.target_user?.suspended && <Btn r={r} a="unsuspend_user" busy={busy} act={act}>Lift suspension</Btn>}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Btn({ r, a, busy, act, danger, children }: { r: ModReport; a: Action; busy: string; act: (r: ModReport, a: Action) => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <Button size="sm" variant={danger ? "danger" : "secondary"} loading={busy === `${r.id}:${a}`} disabled={!!busy} onClick={() => act(r, a)}>
      {children}
    </Button>
  );
}
