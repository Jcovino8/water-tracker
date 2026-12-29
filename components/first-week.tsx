"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCachedState } from "@/lib/view-cache";
import { Moji, type MojiName } from "@/components/tallymoji";
import { Icon } from "@/components/ui";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import type { Overview } from "@/lib/tally";

const HIDDEN = "fathom_firstweek_hidden";
const DONE = "fathom_firstweek_done";

type Status = { tag: boolean; reminders: boolean; friend: boolean };

/** Each lookup fails soft: an error just leaves that step not done. */
async function fetchStatus(userId: string): Promise<Status> {
  const ok = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    try { const { count, error } = await q; return !error && (count ?? 0) > 0; } catch { return false; }
  };
  const [tags, nfcLogs, reminders, friend] = await Promise.all([
    ok(sb.from("nfc_tags").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_active", true)),
    ok(sb.from("water_entries").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("source", "nfc")),
    ok(sb.from("coach_settings").select("user_id", { count: "exact", head: true }).eq("user_id", userId).eq("enabled", true)),
    ok(sb.from("friendships").select("id", { count: "exact", head: true }).eq("status", "accepted").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)),
  ]);
  return { tag: tags || nfcLogs, reminders, friend };
}

function inFirstWeek(o: Overview) {
  if (!o.first_day) return true;
  const days = (Date.parse(o.today + "T12:00:00Z") - Date.parse(o.first_day + "T12:00:00Z")) / 864e5;
  return days < 7;
}

/**
 * "Your first week" getting-started checklist on Home (0027). Only real data; nothing is unlocked or rewarded
 * by any step, and reminders stay optional (App Review 5.1.2(i)).
 */
export function FirstWeek({ overview, userId, onLogFirst, show = true, onEligible }: { overview: Overview; userId: string | null; onLogFirst: () => void; show?: boolean; onEligible?: (v: boolean) => void }) {
  const [status, setStatus] = useCachedState<Status | null>("home.firstWeek", null);
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem(HIDDEN); } catch { return false; } });
  const [doneBefore] = useState(() => { try { return !!localStorage.getItem(DONE); } catch { return false; } });
  const eligible = !!userId && inFirstWeek(overview) && !hidden && !doneBefore;

  useEffect(() => {
    if (!eligible || !userId) return;
    let live = true;
    const run = () => fetchStatus(userId).then((s) => { if (live) setStatus(s); });
    run();
    window.addEventListener("focus", run);
    window.addEventListener("fathom:reminders-changed", run); // 0170: the Home reminder ask just turned them on
    return () => { live = false; window.removeEventListener("focus", run); window.removeEventListener("fathom:reminders-changed", run); };
  }, [eligible, userId, overview.first_day, setStatus]);

  const items: { key: string; moji: MojiName; label: string; done: boolean; href?: string; optional?: boolean }[] = status ? [
    { key: "log", moji: "drop", label: "Log your first drink", done: !!overview.first_day },
    { key: "tag", moji: "tap", label: "Pair your Fathom tag", done: status.tag, href: "/pair-chip" },
    { key: "remind", moji: "sparkle", label: "Turn on reminders", done: status.reminders, href: "/coach/reminders", optional: true },
    { key: "friend", moji: "crew", label: "Add a friend", done: status.friend, href: "/social" },
    { key: "goal", moji: "target", label: "Hit your goal once", done: overview.goal_days > 0 },
  ] : [];
  const done = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && done === items.length;

  useEffect(() => {
    if (allDone) try { localStorage.setItem(DONE, "1"); } catch { /* storage disabled */ }
  }, [allDone]);

  const visible = eligible && !!status;
  useEffect(() => { onEligible?.(visible); }, [visible, onEligible]);

  if (!visible || !show) return null;

  if (allDone) {
    return (
      <div className="mt-4 flex items-center gap-3 rounded-[20px] border border-line bg-surface p-4" role="status">
        <Moji name="party" size={32} />
        <p className="text-[0.9375rem] font-semibold">First week, done</p>
      </div>
    );
  }

  const row = "flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-ink/5";
  return (
    <section className="mt-4 overflow-hidden rounded-[20px] border border-line bg-surface" aria-label="Your first week">
      <div className="flex items-center gap-2 px-4 pt-4">
        <p className="text-[0.9375rem] font-semibold">Your first week</p>
        <span className="num ml-auto text-[13px] font-semibold text-ink-2">{done} of {items.length}</span>
        <button type="button" aria-label="Hide first week checklist" onClick={() => { try { localStorage.setItem(HIDDEN, "1"); } catch { /* storage disabled */ } setHidden(true); }}
          className="-mr-3 -my-1.5 grid h-11 w-11 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
      </div>
      <div className="mx-4 mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-hydro transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ul className="mt-2 divide-y divide-line pb-1">
        {items.map((i) => {
          const body = (
            <>
              <Moji name={i.moji} size={26} gray={i.done} />
              <span className={`min-w-0 flex-1 text-[0.9375rem] ${i.done ? "text-ink-3 line-through decoration-ink-3/50" : "font-medium"}`}>
                {i.label}{i.optional && !i.done && <span className="ml-2 text-[0.75rem] font-normal text-ink-3">Optional</span>}
              </span>
              {i.done ? <span className="text-good"><Icon name="check" size={18} /></span> : (i.href || i.key === "log") ? <span className="text-ink-3"><Icon name="chevron" size={16} /></span> : null}
            </>
          );
          const label = `${i.label}${i.done ? ", done" : ""}`;
          return (
            <li key={i.key}>
              {i.done ? <div className={row}>{body}<span className="sr-only">, done</span></div>
                : i.href ? <Link href={i.href} className={row} aria-label={label}>{body}</Link>
                : i.key === "log" ? <button type="button" className={row} aria-label={label} onClick={onLogFirst}>{body}</button>
                : <div className={row}>{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
