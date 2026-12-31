"use client";

// A group, WHOOP-team style: cover photo, a live chat, period leaderboards and members.

import { longPress, ReportSheet } from "@/components/report-sheet";
import { useBlocked } from "@/lib/blocks";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageLoader } from "@/components/fathom-logo";
import { Avatar, Button, CopyFlash, Dial, Field, Icon, Label, Notice, Segmented, Sheet, Skeleton, haptic, toast, useCopied } from "@/components/ui";
import { Moji, type MojiName } from "@/components/tallymoji";

const FACT_MOJI: Record<FactKind, MojiName> = { volume: "bottle", rate: "wave", weight: "dumbbell", height: "up", other: "drop" };
import { AvatarPicker } from "@/components/avatar-picker";
import { useSession } from "@/components/app-shell";
import { errorText, fetchCrew, fmtOz, leaveGroup, type CrewPerson } from "@/lib/tally";
import { pickFacts, type FactKind } from "@/lib/fun-facts";
import { tieRanks } from "@/components/challenges";
import { nativeShare } from "@/lib/native";
import {
  cheerGroupGoal, fetchCheers, fetchGroup, fetchGroupAllTime, fetchMessages, fetchMyGroups, inviteToGroup, subscribeCheers, markGroupRead, removeGroupMember, removeGroupPhotos, sendMessage, subscribeMessages, updateGroup, uploadGroupPhoto,
  type GroupAllTime, type GroupDetail, type GroupMember, type GroupMessage, type GroupPeriod, rankScore, byRank,
} from "@/lib/groups";

type Tab = "board" | "chat" | "members";

/** Friendly copy for "you were removed / group deleted / bad link" instead of raw Postgres errors. */
function groupError(e: unknown) {
  // Match the raw error: errorText already maps 42501/22P02 to the generic line (0140).
  const raw = e && typeof e === "object" ? e as { message?: unknown; code?: unknown } : { message: e };
  const m = String(raw.message ?? ""), code = typeof raw.code === "string" ? raw.code : "";
  if (code === "22P02" || /invalid input syntax for type uuid/i.test(m)) return "That group link isn't valid.";
  // block_suspended_writes also raises 42501; its own sentence is already user-facing.
  if (/suspended/i.test(m)) return "Your account is suspended for breaking the community rules.";
  if (code === "42501" || /not a member|row-level security/i.test(m)) return "You're not in this group anymore. It may have been deleted, or the owner removed you.";
  return errorText(e);
}

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId } = useSession();
  const [tab, setTab] = useState<Tab>("board");
  const reduceMotion = useReducedMotion();
  const [period, setPeriod] = useState<GroupPeriod>("today");
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [messages, setMessages] = useState<GroupMessage[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [reportingGroup, setReportingGroup] = useState(false);
  const tabRef = useRef(tab);
  useEffect(() => { tabRef.current = tab; }, [tab]);
  const periodRef = useRef(period);
  useEffect(() => { periodRef.current = period; }, [period]);

  const load = useCallback(async (p: GroupPeriod) => {
    try { setDetail(await fetchGroup(id, p)); setError(""); } catch (e) { setError(groupError(e)); }
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- data load
  useEffect(() => { load(period); }, [load, period]);

  // Messages: load once, then stay live for the whole visit (so the Chat tab can show unread).
  useEffect(() => {
    let alive = true;
    fetchMessages(id).then((m) => { if (alive) setMessages(m); }).catch(() => { if (alive) setMessages([]); });
    const off = subscribeMessages(id, (m) => {
      setMessages((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
      if (m.user_id !== userId) {
        if (tabRef.current === "chat") void markGroupRead(id); else setUnread((n) => n + 1);
        if (m.kind === "system" && m.meta.type === "goal") void load(periodRef.current);
      }
    }, (mid) => setMessages((cur) => cur?.filter((x) => x.id !== mid) ?? cur));
    return () => { alive = false; off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- subscribe once per group
  }, [id, userId]);

  // Messages missed before this visit count on the Chat tab too; links from the bell or an unread card open Chat directly.
  useEffect(() => {
    const t = setTimeout(() => { if (new URLSearchParams(window.location.search).get("tab") === "chat") setTab("chat"); }, 0);
    fetchMyGroups().then((gs) => { const n = gs.find((g) => g.id === id)?.unread ?? 0; if (n && tabRef.current !== "chat") setUnread((u) => Math.max(u, n)); }).catch(() => {});
    return () => clearTimeout(t);
  }, [id]);

  useEffect(() => {
    if (tab === "chat") { void markGroupRead(id); setUnread(0); } // eslint-disable-line react-hooks/set-state-in-effect -- clear badge on open
  }, [tab, id]);

  const people = useMemo(() => new Map((detail?.members ?? []).map((m) => [m.id, m])), [detail]);

  if (!detail) {
    return (
      <div className="space-y-4 pt-6">
        {error ? (
          <>
            <Notice>{error}</Notice>
            <Link href="/social?tab=groups" className="flex h-12 items-center justify-center rounded-full bg-ink text-[0.9375rem] font-semibold text-white">Back to groups</Link>
          </>
        ) : <PageLoader className="min-h-[65dvh]" />}
      </div>
    );
  }
  const g = detail.group;

  return (
    <div>
      {/* Cover. On Chat it collapses to a 56pt glass bar so the conversation gets the room (0159). */}
      {tab === "chat" ? (
        <motion.section layout={!reduceMotion} transition={{ duration: reduceMotion ? 0 : 0.25 }}
          className="sticky top-[env(safe-area-inset-top)] z-20 -mx-5 mt-[calc(env(safe-area-inset-top)+8px)] flex h-14 items-center gap-3 border-b border-line bg-surface/80 px-5 backdrop-blur-xl">
          <button type="button" onClick={() => { setTab("board"); requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" })); }} aria-label="Back to group" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></button>
          <div className="min-w-0 flex-1">
            <h1 className="num truncate text-[20px] font-bold uppercase leading-none tracking-wide">{g.name}</h1>
            <p className="mt-0.5 text-[0.75rem] text-ink-3">{g.member_count} {g.member_count === 1 ? "member" : "members"}</p>
          </div>
          {g.is_owner && <button type="button" aria-label="Edit group" onClick={() => setEditing(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2"><Icon name="edit" size={17} /></button>}
        </motion.section>
      ) : (
      <motion.section layout={!reduceMotion} transition={{ duration: reduceMotion ? 0 : 0.25 }} className="relative -mx-5 h-[230px] overflow-hidden">
        {g.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- user-uploaded storage image
          <img src={g.photo_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(47,211,240,0.45),transparent_60%),radial-gradient(ellipse_at_80%_80%,rgba(124,58,237,0.35),transparent_60%)] bg-surface">
            <span className="num absolute right-6 top-1/2 -translate-y-1/2 text-[120px] font-bold leading-none text-white/[0.07]">{g.name.slice(0, 2).toUpperCase()}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/10 to-black" />
        <div className="absolute inset-x-5 top-[calc(env(safe-area-inset-top)+16px)] flex justify-between">
          <Link href="/social?tab=groups" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-white/60 backdrop-blur"><Icon name="back" size={18} /></Link>
          <div className="flex gap-2">
            {g.is_owner && <button type="button" aria-label="Edit group" onClick={() => setEditing(true)} className="grid h-10 w-10 place-items-center rounded-full bg-white/60 backdrop-blur"><Icon name="edit" size={17} /></button>}
          </div>
        </div>
        <div className="absolute inset-x-5 bottom-4">
          <h1 className="num break-words text-[34px] font-bold uppercase leading-none tracking-wide text-white [overflow-wrap:anywhere] [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]">{g.name}</h1>
          <p className="mt-1.5 truncate text-[0.875rem] font-medium text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,0.55)]">{g.member_count} {g.member_count === 1 ? "member" : "members"}{g.description ? ` · ${g.description}` : ""}</p>
        </div>
      </motion.section>
      )}

      <Segmented kind="tabs" label="Group sections" className="mt-4" value={tab} onChange={setTab}
        options={[{ value: "board", label: "Leaderboard" }, { value: "chat", label: unread ? `Chat · ${unread}` : "Chat" }, { value: "members", label: "Members" }]} />
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}

      {tab === "board" && <Board detail={detail} period={period} setPeriod={setPeriod} />}
      {tab === "chat" && <Chat groupId={id} userId={userId} messages={messages} setMessages={setMessages} people={people} />}
      {tab === "members" && (
        <Members detail={detail} userId={userId} onReport={() => setReportingGroup(true)}
          onRemove={async (m) => {
            if (!confirm(`Remove ${m.display_name} from ${g.name}?`)) return;
            const r = await removeGroupMember(g.id, m.id).catch((e) => ({ ok: false, error: errorText(e) }));
            if (!r.ok) toast(r.error || "Couldn't remove."); else { toast("Removed"); void load(period); }
          }}
          onLeave={async () => {
            if (!confirm(g.is_owner ? "Delete this group for everyone?" : "Leave this group?")) return;
            const r = await leaveGroup(g.id);
            if (!r.ok) { toast(r.error || "Something went wrong."); return; }
            if (g.is_owner) await removeGroupPhotos(g.id);
            toast(g.is_owner ? "Group deleted" : "Left group");
            router.replace("/social?tab=groups");
          }} />
      )}

      <EditSheet open={editing} onClose={() => setEditing(false)} detail={detail} onSaved={() => load(period)} />
      {!g.is_owner && (
        <ReportSheet open={reportingGroup} onClose={() => setReportingGroup(false)} kind="group"
          targetUserId={detail.members.find((m) => m.role === "owner")?.id}
          context={{ group_id: g.id, group_name: g.name.slice(0, 120), description: g.description?.slice(0, 300) ?? null, photo_url: g.photo_url ?? null }} />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- leaderboard */

const PERIOD_LABEL: Record<GroupPeriod, string> = { today: "Today", week: "This week" };

function Board({ detail, period, setPeriod }: { detail: GroupDetail; period: GroupPeriod; setPeriod: (p: GroupPeriod) => void }) {
  const ranked = byRank(detail.members.filter((m) => m.visible));
  const hidden = detail.members.filter((m) => !m.visible);
  const podium = ranked.slice(0, 3);
  const order = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
  const me = ranked.findIndex((m) => m.is_me);
  const hits = ranked.reduce((s, m) => s + (m.goal_days ?? 0), 0);
  // Nobody has logged yet: no podium, ranks or "#1" until someone does (0110, same rule as Crew).
  // Based on oz, not the floored pct (0173): 0.8 oz of 90 is 0% but is still the first log of the day.
  const unranked = ranked.every((m) => !Number(m.oz));
  // Ties share a rank everywhere on the board (0158, same rule as Crew and Challenges).
  const ranks = tieRanks(ranked.map(rankScore));
  const rankOf = (m: GroupMember) => ranks[ranked.indexOf(m)] ?? "";
  const rankNum = (m: GroupMember) => Number(rankOf(m).replace("T-", "")) || 0;
  const ordinal = ["first", "second", "third"];
  const myTied = me >= 0 && ranks[me]?.startsWith("T-");

  return (
    <div className="mt-4">
      {/* Same header as the leaderboard on Crew. */}
      <div className="flex items-center justify-between px-1">
        <h2 className="caps text-[0.8125rem] text-ink">Standings</h2>
        <Segmented label="Leaderboard period" className="w-40" value={period} onChange={setPeriod} options={[{ value: "today", label: "Today" }, { value: "week", label: "Week" }]} />
      </div>

      {unranked && ranked.length > 1 && <p className="mt-4 text-center text-[0.8125rem] text-ink-3">{period === "week" ? "No logs yet this week." : "New day. First to log takes the lead."}</p>}
      {podium.length > 0 && !unranked && (
        <section className="mt-6 flex items-end justify-center gap-3">
          {order.map((m) => {
            const rank = rankNum(m);
            const first = rank === 1;
            const tied = rankOf(m).startsWith("T-");
            return (
              <motion.div key={m.id} layout role="group" aria-label={`${m.is_me ? "You" : m.display_name}, ${tied ? "tied for" : ""} ${ordinal[rank - 1] ?? `rank ${rank}`}, ${m.pct}%`.replace(/\s+/g, " ")} className="flex w-[30%] flex-col items-center text-center" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: rank * 0.08 }}>
                {first && <Moji name="crown" size={30} className="mb-1" />}
                <div className={`rounded-full p-[3px] ${first ? "bg-gradient-to-br from-amber-200 to-amber-500" : rank === 2 ? "bg-slate-300/70" : "bg-amber-700/70"}`}>
                  <Avatar name={m.display_name} url={m.avatar_url} size={first ? 76 : 60} />
                </div>
                <p className="mt-2 w-full truncate text-[0.875rem] font-semibold">{m.is_me ? "You" : m.display_name.split(" ")[0]}</p>
                <p className="num text-[22px] font-bold leading-none" style={{ color: (m.pct ?? 0) >= 100 ? "var(--good)" : "var(--hydro)" }}>{m.pct}%</p>
                <div className={`mt-2 w-full rounded-t-[14px] ${first ? "h-20 bg-amber-400/15" : rank === 2 ? "h-14 bg-ink/[0.07]" : "h-10 bg-ink/[0.05]"} grid place-items-center`}>
                  <span className="num text-[26px] font-bold text-ink/30">{rank}</span>
                </div>
              </motion.div>
            );
          })}
        </section>
      )}

      <div className="mt-4 grid grid-cols-3 divide-x divide-line rounded-[20px] border border-line bg-surface py-3.5 text-center">
        <div><p className="num text-[22px] font-bold leading-none">{me >= 0 && !unranked ? `#${ranks[me].replace("T-", "")}` : "–"}</p><Label className="mt-1">{myTied && !unranked ? "Your rank · tied" : "Your rank"}</Label></div>
        <div><p className="num text-[22px] font-bold leading-none">{hits}</p><Label className="mt-1">Goals hit</Label></div>
        <div><p className="num text-[22px] font-bold leading-none">{detail.days}</p><Label className="mt-1">{detail.days === 1 ? "Day" : "Days"}</Label></div>
      </div>

      <p className="caps mt-6 mb-2 text-[0.6875rem] text-ink-3">{PERIOD_LABEL[period]} · % of goal</p>
      <ol className="space-y-2">
        {ranked.map((m, i) => (
          <motion.li layout key={m.id} transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className={`flex items-center gap-3 rounded-[20px] border px-4 py-3 ${m.is_me ? "border-hydro/40 bg-hydro/[0.06]" : "border-line bg-surface"}`}>
            {unranked ? null : ranks[i] === "1" || ranks[i] === "T-1" ? ((m.pct ?? 0) > 0 ? <Moji name="crown" size={26} title={ranks[i] === "T-1" ? "Tied for first" : "Leader"} /> : null)
              : <span className={`num w-[26px] text-center font-bold text-ink-3 ${ranks[i].startsWith("T") ? "text-[0.8125rem]" : "text-[20px]"}`}>{ranks[i]}</span>}
            <Avatar name={m.display_name} url={m.avatar_url} size={40} />
            <span className="min-w-0 flex-1">
              <Link href={`/friends/${m.id}`} className="block truncate text-[0.9375rem] font-semibold">{m.display_name}{m.is_me && <span className="ml-1.5 text-ink-3">(you)</span>}</Link>
              <span className="block truncate text-[0.8125rem] text-ink-3">
                {fmtOz(m.oz ?? 0)} oz{period !== "today" && <> · {m.goal_days}/{detail.days} goal {detail.days === 1 ? "day" : "days"}</>}
              </span>
            </span>
            <Dial value={(m.pct ?? 0) / 100} size={46} stroke={5} color={(m.pct ?? 0) >= 100 ? "var(--good)" : "var(--hydro)"}>
              <span className="num text-[13px] font-bold">{m.pct}%</span>
            </Dial>
          </motion.li>
        ))}
        {hidden.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-[20px] border border-line bg-surface px-4 py-3 opacity-60">
            <span className="w-[26px]" /><Avatar name={m.display_name} url={m.avatar_url} size={40} />
            <span className="min-w-0 flex-1"><Link href={`/friends/${m.id}`} className="block truncate text-[0.9375rem] font-semibold">{m.display_name}</Link><span className="block text-[0.8125rem] text-ink-3">Keeps totals private</span></span>
            <Icon name="lock" size={16} className="text-ink-3" />
          </li>
        ))}
      </ol>

      <GroupStats detail={detail} />
    </div>
  );
}

/* ---------------------------------------------------------------- group stats + fun facts */

function GroupStats({ detail }: { detail: GroupDetail; period?: GroupPeriod; ranked?: GroupMember[] }) {
  // Mixes today, this week and all time so the panel changes every day (independent of the board toggle).
  const gid = detail.group.id;
  const [today, setToday] = useState<GroupDetail | null>(null);
  const [week, setWeek] = useState<GroupDetail | null>(null);
  const [all, setAll] = useState<GroupAllTime | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.allSettled([fetchGroup(gid, "today"), fetchGroup(gid, "week"), fetchGroupAllTime(gid)]).then(([t, w, a]) => {
      if (!live) return;
      if (t.status === "fulfilled") setToday(t.value);
      if (w.status === "fulfilled") setWeek(w.value);
      if (a.status === "fulfilled") setAll(a.value);
    });
    return () => { live = false; };
  }, [gid, detail]);

  const vis = (d: GroupDetail | null) => (d?.members ?? []).filter((m) => m.visible);
  const sum = (ms: GroupMember[]) => ms.reduce((s, m) => s + Number(m.oz ?? 0), 0);
  const tMem = vis(today), wMem = vis(week), wCount = wMem.length;
  const tTotal = sum(tMem), wTotal = sum(wMem);
  const allTotal = Math.max(Number(all?.total_oz ?? 0), wTotal);
  const facts = pickFacts(allTotal, Math.max(1, wCount), `${gid}:${detail.today}:all`);
  const [i, setI] = useState(0);
  if (!today && !week && !all) return null;

  const hero = facts.length ? facts[i % facts.length] : null;
  const more = facts.length > 1 ? [1, 2].map((k) => facts[(i + k) % facts.length]).filter((f, k, a) => f !== hero && a.indexOf(f) === k) : [];
  const nm = (m: GroupMember) => (m.is_me ? "You" : m.display_name.split(" ")[0]);
  const names = (ms: GroupMember[]) => ms.length === 0 ? "" : ms.length === 1 ? nm(ms[0]) : ms.length === 2 ? `${nm(ms[0])} and ${nm(ms[1])}` : `${nm(ms[0])} +${ms.length - 1}`;

  // Today: who already hit their goal.
  const hitToday = tMem.filter((m) => (m.goal_days ?? 0) > 0).sort((a, b) => Number(b.is_me) - Number(a.is_me));
  // Week: hit rate and most consistent (goal days, never most volume).
  const wDays = week?.days ?? 1;
  const wSlots = wMem.length * wDays, wHits = wMem.reduce((s, m) => s + (m.goal_days ?? 0), 0);
  const bestDays = Math.max(0, ...wMem.map((m) => m.goal_days ?? 0));
  const consistent = bestDays > 0 ? wMem.filter((m) => (m.goal_days ?? 0) === bestDays).sort((a, b) => Number(b.is_me) - Number(a.is_me)) : [];
  // All time.
  const allRate = all && all.member_days ? Math.round((all.goal_days / all.member_days) * 100) : null;
  const since = all?.since ? new Date(all.since + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  const best = all?.best_day;
  const bestLabel = best ? (best.day === detail.today ? "Today" : new Date(best.day + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })) : "";
  const gallons = allTotal / 128;

  return (
    <section className="mt-8">
      <p className="caps mb-2 text-[0.6875rem] text-ink-3">Group stats</p>
      <div className="overflow-hidden rounded-[24px] border border-line bg-gradient-to-br from-hydro/[0.12] via-surface to-surface p-5">
        <Label>All time together</Label>
        <p className="mt-1 flex items-baseline gap-2"><span className="num text-[44px] font-bold leading-none">{fmtOz(allTotal)}</span><span className="text-[0.9375rem] font-semibold text-ink-2">oz</span></p>
        <p className="mt-1 text-[0.8125rem] text-ink-3">{gallons >= 1 && <>{Math.round(gallons * 10) / 10} gallons · </>}{since ? `since ${since}` : `${Math.round(allTotal * 0.02957 * 10) / 10} liters`}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {([["Today", tTotal], ["This week", wTotal], ["All time", allTotal]] as const).map(([l, v]) => (
            <div key={l} className="rounded-[14px] bg-white/60 px-2.5 py-2">
              <p className="text-[0.6875rem] font-semibold text-ink-3">{l}</p>
              <p className="num text-[1.0625rem] font-bold leading-tight">{fmtOz(v)}<span className="ml-0.5 text-[0.75rem] font-semibold text-ink-3">oz</span></p>
            </div>
          ))}
        </div>
        {hero ? (
          <AnimatePresence mode="wait">
            <motion.button key={hero.key + i} type="button" onClick={() => setI((n) => n + 1)} aria-label="Show another fun fact"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}
              className="mt-3 flex w-full items-center gap-3 rounded-[18px] bg-white/60 p-3.5 text-left active:scale-[0.99]">
              <Moji name={FACT_MOJI[hero.kind]} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block text-[1rem] font-semibold leading-snug">{/^(weighs|fills|could|would|is|equals|matches|covers)\b/i.test(hero.text) ? <>Your group&apos;s total {hero.text[0].toLowerCase() + hero.text.slice(1)}</> : <>That&apos;s {hero.text[0].toLowerCase() + hero.text.slice(1)}</>}</span>
                <span className="mt-0.5 block text-[0.75rem] text-ink-3">{hero.detail ?? "Tap for another"}</span>
              </span>
              <Icon name="chevron" size={16} className="shrink-0 text-ink-3" />
            </motion.button>
          </AnimatePresence>
        ) : (
          <p className="mt-4 text-[0.875rem] text-ink-2">Log some water and the fun facts start rolling in.</p>
        )}
        {more.length > 0 && (
          <ul className="mt-3 space-y-2">
            {more.map((f) => (
              <li key={f.key} className="flex items-center gap-2.5 text-[0.8125rem] text-ink-2"><Moji name={FACT_MOJI[f.kind]} size={28} /><span className="min-w-0 flex-1">{f.text}</span></li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Goals hit today" value={`${hitToday.length} of ${tMem.length || wMem.length}`} sub={hitToday.length ? names(hitToday) : "First to finish takes it"} />
        <Stat label="Week hit rate" value={wSlots ? `${Math.round((wHits / wSlots) * 100)}%` : "–"} sub={`${wHits} of ${wSlots} member-days`} />
        <Stat label="Most consistent" value={consistent.length ? (consistent.length > 2 ? `${consistent.length} tied` : names(consistent)) : "–"} sub={consistent.length ? `${bestDays} of ${wDays} this week` : "First goal day takes it"} />
        <Stat label="Best group day" value={best ? `${fmtOz(best.oz)} oz` : "–"} sub={best ? bestLabel : "Still to come"} />
        <Stat label="All-time hit rate" value={allRate === null ? "–" : `${allRate}%`} sub={all ? `${all.goal_days} goal days together` : undefined} />
        <Stat label="Avg per member" value={`${fmtOz(wMem.length ? wTotal / wMem.length : 0)} oz`} sub="this week" />
      </div>
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[20px] border border-line bg-surface p-4">
      <Label>{label}</Label>
      <p className="num mt-1 truncate text-[22px] font-bold leading-tight">{value}</p>
      {sub && <p className="mt-0.5 truncate text-[0.75rem] text-ink-3">{sub}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- chat */

const dayLabel = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Chat({ groupId, userId, messages, setMessages, people }: {
  groupId: string; userId: string; messages: GroupMessage[] | null;
  setMessages: React.Dispatch<React.SetStateAction<GroupMessage[] | null>>; people: Map<string, GroupMember>;
}) {
  const [input, setInput] = useState("");
  const [reported, setReported] = useState<GroupMessage | null>(null);
  const blocked = useBlocked();
  const queue = useRef<Promise<void>>(Promise.resolve()); // send in order; typing ahead never drops a message
  // Goal cheers (0159): message id -> user ids, in the order they cheered. Live while the chat is open.
  const [cheers, setCheers] = useState<Map<string, string[]>>(new Map());
  const [cheerList, setCheerList] = useState<string[] | null>(null);
  const addCheer = useCallback((c: { message_id: string; user_id: string }) => setCheers((cur) => {
    const ids = cur.get(c.message_id) ?? [];
    if (ids.includes(c.user_id)) return cur;
    return new Map(cur).set(c.message_id, [...ids, c.user_id]);
  }), []);
  // Live cheers for the whole group; stored cheers are fetched only for goal rows that are loaded (0167).
  const cheersFetched = useRef<{ group: string; ids: Set<string> }>({ group: "", ids: new Set() });
  useEffect(() => subscribeCheers(groupId, addCheer), [groupId, addCheer]);
  useEffect(() => {
    if (cheersFetched.current.group !== groupId) cheersFetched.current = { group: groupId, ids: new Set() };
    const seen = cheersFetched.current.ids;
    const ids = (messages ?? []).filter((m) => m.kind === "system" && m.meta?.type === "goal" && !seen.has(m.id)).map((m) => m.id);
    if (!ids.length) return;
    ids.forEach((id) => seen.add(id));
    fetchCheers(groupId, ids).then((rows) => rows.forEach(addCheer)).catch(() => ids.forEach((id) => seen.delete(id)));
  }, [groupId, messages, addCheer]);
  async function cheer(m: GroupMessage) {
    setCheers((cur) => new Map(cur).set(m.id, [...(cur.get(m.id) ?? []), userId]));
    haptic(10);
    try { await cheerGroupGoal(m.id, userId); }
    catch {
      setCheers((cur) => new Map(cur).set(m.id, (cur.get(m.id) ?? []).filter((u) => u !== userId)));
      toast("Couldn't send that cheer");
    }
  }
  const end = useRef<HTMLDivElement>(null);
  const count = messages?.length ?? 0;
  // Keep the newest message in view (above the sticky composer and tab bar).
  const first = useRef(true);
  useEffect(() => {
    const top = document.documentElement.scrollHeight;
    window.scrollTo({ top, behavior: first.current ? "auto" : "smooth" });
    if (count) first.current = false;
  }, [count]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const body = input.trim();
    if (!body) return;
    const temp: GroupMessage = { id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, group_id: groupId, user_id: userId, kind: "text", body, meta: {}, created_at: new Date().toISOString(), pending: true };
    setMessages((cur) => [...(cur ?? []), temp]);
    setInput("");
    haptic(8);
    queue.current = queue.current.then(async () => {
      try {
        const saved = await sendMessage(groupId, userId, body);
        setMessages((cur) => {
          const rest = (cur ?? []).filter((m) => m.id !== temp.id);
          return rest.some((m) => m.id === saved.id) ? rest : [...rest, saved];
        });
      } catch (err) {
        setMessages((cur) => (cur ?? []).filter((m) => m.id !== temp.id));
        setInput((cur) => cur || body);
        toast(groupError(err));
      }
    });
  }

  return (
    <div className="flex min-h-[calc(100dvh-420px)] flex-col">
      <div className="flex-1 pb-4 pt-4" role="log" aria-live="polite" aria-relevant="additions" aria-label="Group chat">
        {messages === null ? (
          <div className="space-y-3"><Skeleton className="h-12 w-2/3" /><Skeleton className="ml-auto h-10 w-1/2" /></div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center pt-8 text-center">
            <Moji name="crew" size={60} />
            <p className="mt-3 text-[1.0625rem] font-semibold">Start the conversation</p>
            <p className="mt-1 max-w-[280px] text-[0.875rem] text-ink-2">Trash talk, encouragement, reminders. Goal hits and new members show up here automatically.</p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.filter((x) => !x.user_id || !blocked.has(x.user_id)).map((m, i, list) => {
              const prev = list[i - 1];
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
              const who = m.user_id ? people.get(m.user_id) : undefined;
              const name = who?.display_name ?? "Former member";
              const mine = m.user_id === userId;
              const firstOfRun = newDay || !prev || prev.user_id !== m.user_id || prev.kind !== "text" ||
                new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 5 * 60 * 1000;
              return (
                <motion.div key={m.id} layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                  {newDay && <p className="caps my-4 text-center text-[0.6875rem] text-ink-3">{dayLabel(m.created_at)}</p>}
                  {m.kind === "system" && m.meta.type === "goal" ? (() => {
                    const by = (cheers.get(m.id) ?? []).filter((u) => !blocked.has(u));
                    const iCheered = by.includes(userId);
                    const canCheer = !mine && !!m.user_id && !m.id.startsWith("tmp-") && people.has(userId);
                    return (
                      <div className="my-3 flex flex-col items-center gap-1.5">
                        <div className="flex max-w-full items-center gap-2">
                          <span className="flex min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[0.8125rem] text-ink-2">
                            <Moji name="party" size={18} />
                            <span><span className="font-semibold text-ink">{mine ? "You" : name}</span> {mine ? m.body.replace(/\btheir\b/g, "your") : m.body}{m.meta.oz ? ` · ${m.meta.oz} oz` : ""}</span>
                            <span className="shrink-0 whitespace-nowrap text-[0.6875rem] tabular-nums text-ink-3">{timeLabel(m.created_at)}</span>
                          </span>
                          {canCheer && (
                            <button type="button" disabled={iCheered} onClick={() => cheer(m)} aria-label={iCheered ? `Cheered ${name.split(" ")[0]}` : `Cheer ${name.split(" ")[0]}`}
                              className={`flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface-2 pl-2 pr-3 text-[0.8125rem] font-semibold transition active:scale-95 ${iCheered ? "text-hydro" : "text-ink"}`}>
                              <Moji name="party" size={16} />{iCheered ? "Cheered" : "Cheer"}
                            </button>
                          )}
                        </div>
                        {by.length > 0 && (
                          <button type="button" onClick={() => setCheerList(by)} className="flex items-center gap-1.5 text-[0.75rem] text-ink-3" aria-label={`${by.length} cheered. Show who`}>
                            <span className="flex pl-1" aria-hidden>{by.slice(0, 3).map((u) => { const p = people.get(u); return <span key={u} className="-ml-1 rounded-full ring-2 ring-white/90"><Avatar name={p?.display_name ?? "Member"} url={p?.avatar_url} size={18} /></span>; })}</span>
                            {by.length} cheered
                          </button>
                        )}
                      </div>
                    );
                  })() : m.kind === "system" ? (
                    <div className="my-3 flex justify-center">
                      <span className="flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[0.8125rem] text-ink-2">
                        <Moji name={m.meta.type === "goal" ? "party" : "crew"} size={18} />
                        <span><span className="font-semibold text-ink">{mine ? "You" : name}</span> {mine ? m.body.replace(/\btheir\b/g, "your") : m.body}{m.meta.type === "goal" && m.meta.oz ? ` · ${m.meta.oz} oz` : ""}</span>
                        <span className="text-[0.6875rem] tabular-nums text-ink-3">{timeLabel(m.created_at)}</span>
                      </span>
                    </div>
                  ) : (
                    <div className={`flex items-end gap-2 ${mine ? "justify-end" : ""} ${firstOfRun ? "mt-3" : "mt-1"}`}>
                      {!mine && (firstOfRun ? <Avatar name={name} url={who?.avatar_url} size={30} /> : <span className="w-[30px] shrink-0" />)}
                      <div className={`flex min-w-0 max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                        {firstOfRun && !mine && <span className="mb-1 ml-1 text-[0.75rem] font-semibold text-ink-3">{name.split(" ")[0]}</span>}
                        <p {...(!mine && !m.pending ? longPress(() => setReported(m)) : {})} className={`max-w-full select-none whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[20px] px-4 py-2.5 text-[0.9375rem] leading-relaxed ${mine ? "rounded-br-md bg-hydro text-white" : "rounded-bl-md bg-surface-2"} ${m.pending ? "opacity-60" : ""}`}>{m.body}</p>
                        <span className={`mt-0.5 text-[0.6875rem] tabular-nums text-ink-3 ${mine ? "mr-1" : "ml-1"}`}>{m.pending ? "Sending…" : timeLabel(m.created_at)}</span>
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
        <div ref={end} />
      </div>
      <Sheet open={!!cheerList} onClose={() => setCheerList(null)} title="Cheered">
        <ul className="space-y-1 pb-2">
          {(cheerList ?? []).map((u) => { const p = people.get(u); return (
            <li key={u} className="flex items-center gap-3 py-1.5"><Avatar name={p?.display_name ?? "Member"} url={p?.avatar_url} size={36} /><span className="text-[0.9375rem] font-semibold">{u === userId ? "You" : p?.display_name ?? "Former member"}</span></li>
          ); })}
        </ul>
      </Sheet>
      <ReportSheet open={!!reported} onClose={() => setReported(null)} kind="message" targetMessageId={reported?.id} targetUserId={reported?.user_id ?? undefined}
        context={{ group_id: groupId, body: reported?.body?.slice(0, 500) }} />

      <form onSubmit={onSubmit} className="sticky bottom-[calc(88px+env(safe-area-inset-bottom))] flex items-center gap-2 rounded-full border border-line bg-surface-2/95 p-1.5 pl-4 backdrop-blur">
        <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} placeholder="Message the group…" aria-label="Message"
          className="h-10 min-w-0 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-ink-3" />
        <button type="submit" disabled={!input.trim()} aria-label="Send"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-hydro text-white transition disabled:opacity-30">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- members */

function Members({ detail, userId, onRemove, onLeave, onReport }: { detail: GroupDetail; userId: string; onRemove: (m: GroupMember) => void; onLeave: () => void; onReport: () => void }) {
  const g = detail.group;
  const members = [...detail.members].sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : a.display_name.localeCompare(b.display_name)));
  return (
    <div className="mt-5 space-y-5">
      <InviteFriends detail={detail} />
      {g.join_code && <GroupInviteButtons name={g.name} code={g.join_code} />}

      <div className="overflow-hidden rounded-[20px] border border-line">
        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 last:border-0">
            <Avatar name={m.display_name} url={m.avatar_url} size={40} />
            <span className="min-w-0 flex-1">
              <Link href={`/friends/${m.id}`} className="block truncate text-[0.9375rem] font-semibold">{m.display_name}{m.id === userId && <span className="ml-1.5 text-ink-3">(you)</span>}</Link>
              <span className="block truncate text-[0.8125rem] text-ink-3">{m.username ? `@${m.username}` : ""}{m.role === "owner" ? " · Owner" : ""}</span>
            </span>
            {m.visible && m.today_pct !== null && <span className="num text-[13px] text-ink-3">{m.today_pct}% today</span>}
            {g.is_owner && m.id !== userId && (
              <button type="button" aria-label={`Remove ${m.display_name}`} onClick={() => onRemove(m)} className="grid h-9 w-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2"><Icon name="close" size={16} /></button>
            )}
          </div>
        ))}
      </div>

      <Button variant="danger" className="w-full" onClick={onLeave}>{g.is_owner ? "Delete group" : "Leave group"}</Button>
      {!g.is_owner && <button type="button" onClick={onReport} className="mx-auto -mt-2 flex h-11 items-center px-3 text-[0.875rem] font-semibold text-ink-3">Report group</button>}
    </div>
  );
}

/** Pick friends to invite in-app. They get a push and accept from their Groups tab. */
function InviteFriends({ detail }: { detail: GroupDetail }) {
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState<CrewPerson[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const memberIds = useMemo(() => new Set(detail.members.map((m) => m.id)), [detail.members]);
  useEffect(() => {
    if (!open) return;
    fetchCrew(1).then((c) => setFriends(c.friends)).catch(() => setFriends([]));
  }, [open]);
  const list = (friends ?? []).filter((f) => !memberIds.has(f.id));
  async function send() {
    setBusy(true);
    const r = await inviteToGroup(detail.group.id, picked);
    setBusy(false);
    if (!r.ok) return toast(r.error || "Couldn't send invites.");
    haptic([10, 40, 14]);
    toast(r.invited ? `Invited ${r.invited} ${r.invited === 1 ? "friend" : "friends"}` : "They've already been invited");
    setPicked([]); setOpen(false);
  }
  return (
    <>
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}><Icon name="plus" size={18} /> Invite friends</Button>
      <Sheet open={open} onClose={() => { setOpen(false); setPicked([]); }} title={`Invite to ${detail.group.name}`}>
        {friends === null ? <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          : list.length === 0 ? (
            <p className="rounded-[16px] border border-dashed border-line px-4 py-6 text-center text-[0.875rem] text-ink-3">
              {friends.length ? "All your friends are already here." : "Add friends on the Crew tab first, then invite them here."}
            </p>
          ) : (
            <div className="space-y-4">
              <ul className="max-h-[50dvh] space-y-1 overflow-y-auto">
                {list.map((f) => {
                  const on = picked.includes(f.id);
                  return (
                    <li key={f.id}>
                      <button type="button" aria-pressed={on} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== f.id) : [...p, f.id]))}
                        className={`flex w-full items-center gap-3 rounded-[16px] px-2 py-2 text-left ${on ? "bg-hydro/10" : ""}`}>
                        <Avatar name={f.display_name} url={f.avatar_url} size={42} />
                        <span className="min-w-0 flex-1"><span className="block truncate text-[0.9375rem] font-semibold">{f.display_name}</span>{f.username && <span className="block truncate text-[0.8125rem] text-ink-3">@{f.username}</span>}</span>
                        <span className={`grid h-7 w-7 place-items-center rounded-full border-2 ${on ? "border-hydro bg-hydro text-white" : "border-line"}`}>{on && <Icon name="check" size={14} />}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <Button size="lg" className="w-full" loading={busy} disabled={!picked.length} onClick={send}>
                {picked.length ? `Invite ${picked.length} ${picked.length === 1 ? "friend" : "friends"}` : "Pick friends to invite"}
              </Button>
            </div>
          )}
      </Sheet>
    </>
  );
}

/* ---------------------------------------------------------------- edit */

function EditSheet({ open, onClose, detail, onSaved }: { open: boolean; onClose: () => void; detail: GroupDetail; onSaved: () => void }) {
  const g = detail.group;
  const [name, setName] = useState(g.name);
  const [desc, setDesc] = useState(g.description ?? "");
  const [photo, setPhoto] = useState(g.photo_url);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time it opens
  useEffect(() => { if (open) { setName(g.name); setDesc(g.description ?? ""); setPhoto(g.photo_url); setErr(""); } }, [open, g]);

  return (
    <Sheet open={open} onClose={onClose} title="Edit group">
      <div className="space-y-4">
        <div className="flex flex-col items-center">
          <AvatarPicker name={name} url={photo} size={104} busy={busy} onError={setErr}
            onPick={async (blob) => {
              setBusy(true); setErr("");
              try { const url = await uploadGroupPhoto(g.id, blob); setPhoto(url); toast("Group photo updated"); onSaved(); }
              catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
            }} />
          <p className="mt-2 text-[0.8125rem] text-ink-3">Group photo</p>
          {photo && (
            <button type="button" className="mt-1 text-[0.8125rem] font-semibold text-danger" onClick={async () => {
              setBusy(true);
              try { const r = await updateGroup(g.id, { clear_photo: true }); if (!r.ok) throw new Error(r.error); void removeGroupPhotos(g.id); setPhoto(null); onSaved(); }
              catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
            }}>Remove photo</button>
          )}
        </div>
        <Field label="Name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <Field label="Description" placeholder="What's this group about?" value={desc} maxLength={160} onChange={(e) => setDesc(e.target.value)} />
        {err && <Notice>{err}</Notice>}
        <Button size="lg" className="w-full" loading={busy} disabled={!name.trim()} onClick={async () => {
          setBusy(true); setErr("");
          try {
            const r = await updateGroup(g.id, { name: name.trim(), description: desc.trim() });
            if (!r.ok) throw new Error(r.error || "Couldn't save.");
            toast("Saved"); onSaved(); onClose();
          } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
        }}>Save</Button>
      </div>
    </Sheet>
  );
}

/** One compact row: copy the invite link (works for people new to Fathom), or send it. The code is a backup. */
function GroupInviteButtons({ name, code }: { name: string; code: string }) {
  const [linkCopied, copyLink] = useCopied();
  const [codeCopied, copyCode] = useCopied();
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/social?join=${code}`;
  const text = `Join my group "${name}" on Fathom: ${url}`;
  const canShare = typeof navigator !== "undefined" && !!navigator.share;
  return (
    <div>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => copyLink(text).then((ok) => { if (!ok) toast(url); })}>
          <CopyFlash copied={linkCopied} label="Link copied"><Icon name="copy" size={16} /> Copy invite link</CopyFlash>
        </Button>
        {canShare && (
          <button type="button" aria-label="Send invite link" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface-3 active:scale-95" onClick={async () => {
            if (await nativeShare({ text: `Join my group "${name}" on Fathom`, url })) return; // iOS app: native share sheet
            await navigator.share({ text: `Join my group "${name}" on Fathom`, url }).catch(() => {});
          }}><Icon name="share" size={18} /></button>
        )}
      </div>
      <p className="mt-1.5 text-center text-[0.75rem] text-ink-3">
        Works for friends new to Fathom too ·{" "}
        <button type="button" onClick={() => copyCode(code)} className="font-semibold text-ink-2">
          <CopyFlash copied={codeCopied} label="Copied"><span className="num tracking-[0.1em]">Code {code}</span></CopyFlash>
        </button>
      </p>
    </div>
  );
}
