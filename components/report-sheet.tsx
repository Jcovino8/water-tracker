"use client";

import { useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { blockUser, unblockUser } from "@/lib/blocks";
import { errorText } from "@/lib/errors";
import { Button, Field, Notice, Sheet, toast } from "@/components/ui";

export type ReportKind = "user" | "message" | "coach" | "bug" | "group" | "other";

const REASONS: Record<ReportKind, string[]> = {
  user: ["Harassment or bullying", "Inappropriate name or photo", "Spam or fake account", "Something else"],
  message: ["Harassment or bullying", "Hate or threats", "Spam", "Sexual content", "Something else"],
  coach: ["Wrong or unsafe advice", "Logged the wrong thing", "Offensive reply", "Something else"],
  bug: ["Something isn't working", "Tag or logging issue", "Wrong numbers", "Feature idea", "Something else"],
  group: ["Inappropriate name or photo", "Harassment", "Spam", "Something else"],
  other: ["Something else"],
};
const TITLES: Record<ReportKind, string> = { user: "Report user", message: "Report message", coach: "Report Fathom reply", bug: "Report a problem", group: "Report group", other: "Report" };

export function ReportSheet({ open, onClose, kind, targetUserId, targetMessageId, context }: {
  open: boolean; onClose: () => void; kind: ReportKind; targetUserId?: string; targetMessageId?: string; context?: Record<string, unknown>;
}) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);

  function close() { setReason(""); setDetails(""); setError(""); onClose(); }

  async function submit() {
    if (!reason) return setError("Pick a reason.");
    setBusy(true); setError("");
    const { data: s } = await browserSupabase.auth.getSession();
    const { error: err } = await browserSupabase.from("reports").insert({
      // Group reports are stored as kind "other" with context.report = "group" (the reports check is unchanged, 0131).
      reporter_id: s.session?.user.id, kind: kind === "group" ? "other" : kind, reason, details: details.trim() || null,
      target_user_id: targetUserId ?? null, target_message_id: targetMessageId ?? null,
      context: { ...context, ...(kind === "group" ? { report: "group" } : {}), path: window.location.pathname, ua: navigator.userAgent.slice(0, 200) },
    });
    if (!err && alsoBlock && targetUserId && (kind === "user" || kind === "message")) await blockUser(targetUserId).catch(() => {});
    setBusy(false);
    if (err) return setError(errorText(err));
    toast(alsoBlock && targetUserId && (kind === "user" || kind === "message") ? "Reported and blocked." : kind === "bug" ? "Thanks. We'll look into it." : "Report sent. Thanks for flagging it.");
    close();
  }

  return (
    <Sheet open={open} onClose={close} title={TITLES[kind]}>
      <div className="space-y-2">
        {REASONS[kind].map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)}
            className={`flex h-12 w-full items-center rounded-[14px] border px-4 text-left text-[0.9375rem] font-medium transition ${reason === r ? "border-ink bg-ink text-white" : "border-line bg-surface-2"}`}>
            {r}
          </button>
        ))}
      </div>
      <div className="mt-4">
        <Field label="Details (optional)" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 2000))} placeholder={kind === "bug" ? "What happened?" : "Anything we should know?"} />
      </div>
      {targetUserId && (kind === "user" || kind === "message") && (
        <label className="mt-4 flex items-center gap-3 text-[0.9375rem]">
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="h-5 w-5 accent-[var(--hydro)]" />
          Also block them. You won&apos;t see their messages and they can&apos;t add you.
        </label>
      )}
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      <Button size="lg" className="mt-4 w-full" loading={busy} onClick={submit}>Send report</Button>
      {(kind === "user" || kind === "message") && <p className="mt-3 text-center text-[0.75rem] text-ink-3">Reports are private. The person won&apos;t know you reported them.</p>}
    </Sheet>
  );
}

// Module-level so the hold survives the re-render that opening the sheet causes (handlers are recreated each render).
let lpTimer: ReturnType<typeof setTimeout> | undefined;
let lpFired = false;
let lpX = 0, lpY = 0;

/** Press-and-hold (touch) or right-click (desktop) to trigger an action, e.g. opening a report sheet. */
export function longPress(fn: () => void) {
  const cancel = () => { if (lpTimer) clearTimeout(lpTimer); lpTimer = undefined; };
  return {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!lpFired) fn(); },
    onTouchStart: (e: React.TouchEvent) => {
      cancel(); lpFired = false;
      lpX = e.touches[0]?.clientX ?? 0; lpY = e.touches[0]?.clientY ?? 0;
      lpTimer = setTimeout(() => { lpTimer = undefined; lpFired = true; fn(); }, 500);
    },
    // Swallow the click the browser synthesizes on release, or it lands on the sheet's backdrop and closes it.
    onTouchEnd: (e: React.TouchEvent) => { cancel(); if (lpFired) e.preventDefault(); },
    // Finger jitter shouldn't cancel a hold; a real scroll should.
    onTouchMove: (e: React.TouchEvent) => { const p = e.touches[0]; if (p && Math.hypot(p.clientX - lpX, p.clientY - lpY) > 10) cancel(); },
    onTouchCancel: cancel,
  };
}

/** Profile → Blocked people: list and unblock. */
export function BlockedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [people, setPeople] = useState<{ id: string; display_name: string; username: string | null }[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    (async () => {
      const { data: rows } = await browserSupabase.from("user_blocks").select("blocked_id");
      const ids = (rows ?? []).map((r: { blocked_id: string }) => r.blocked_id);
      const { data } = ids.length ? await browserSupabase.from("profiles").select("id, display_name, username").in("id", ids) : { data: [] };
      if (live) setPeople((data ?? []) as { id: string; display_name: string; username: string | null }[]);
    })().catch(() => { if (live) setPeople([]); });
    return () => { live = false; };
  }, [open]);
  return (
    <Sheet open={open} onClose={() => { setPeople(null); onClose(); }} title="Blocked people">
      {people === null ? <p className="text-[0.9375rem] text-ink-3">Loading…</p>
        : people.length === 0 ? <p className="text-[0.9375rem] text-ink-2">You haven&apos;t blocked anyone.</p>
        : (
          <div className="space-y-2">
            {people.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-[14px] bg-surface-2 px-4 py-3">
                <span className="min-w-0"><span className="block truncate text-[0.9375rem] font-medium">{p.display_name}</span>{p.username && <span className="block text-[0.8125rem] text-ink-3">@{p.username}</span>}</span>
                <Button size="sm" variant="secondary" loading={busy === p.id} onClick={async () => {
                  setBusy(p.id);
                  try { await unblockUser(p.id); setPeople((cur) => (cur ?? []).filter((x) => x.id !== p.id)); toast(`Unblocked ${p.display_name}`); }
                  catch { toast("Couldn't unblock. Try again."); }
                  finally { setBusy(null); }
                }}>Unblock</Button>
              </div>
            ))}
          </div>
        )}
    </Sheet>
  );
}
