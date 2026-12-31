"use client";
import { AppHeader } from "@/components/inbox";

import { ReportSheet } from "@/components/report-sheet";
import { useTourTarget } from "@/components/app-tour";
import { useInbox } from "@/lib/inbox";
import { useBlocked } from "@/lib/blocks";
import { crewMem, type CrewTab, type YesterdayRow } from "@/lib/crew-mem";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { WeeklyReset } from "@/components/weekly-reset";
import { FriendSearchSheet, shareFriendInvite } from "@/components/friend-search";
import { normalizeAddUsername } from "@/lib/pending-join";
import { byRank, fetchGroupInvites, fetchMyGroups, rankScore, respondGroupInvite, type GroupInvite, type GroupSummary } from "@/lib/groups";
import { useRouter } from "next/navigation";
import {
  createGroup, Crew, errorText, fetchCrew, fmtOz, joinGroup, removeFriendship, respondFriendRequest,
} from "@/lib/tally";
import { PageLoader } from "@/components/fathom-logo";
import { Avatar, Button, CopyFlash, Card, Dial, EmptyState, Field, Icon, Notice, SectionHeader, Segmented, Sheet, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";
import { browserSupabase } from "@/lib/supabase-browser";
import { ChallengesTab, prefetchChallenges, tieRanks } from "@/components/challenges";
import { ShareButton } from "@/components/share-card";
import { AvatarLevel } from "@/components/level";
import { cachedFriendProfile, fetchFriendProfile, friendLevel } from "@/lib/friend-profile";
import { cheerFriend, fetchMyCheersToday, nudgeFriend } from "@/lib/tally";

type Tab = CrewTab;
type Period = "1" | "7";

// Kept across visits so coming back to Crew, or switching tabs, shows the last data instantly while it refreshes.
const mem = crewMem;

export default function CrewPage() {
  const [picked, setTab] = useState<Tab>(() => mem.tab ?? "friends");
  // The app tour opens the section it's describing; your own pick comes back when it ends.
  const tourAt = useTourTarget();
  const tab: Tab = tourAt === "crew-groups" ? "groups" : tourAt === "crew-challenges" ? "challenges" : tourAt?.startsWith("crew") ? "friends" : picked;
  const [period, setPeriod] = useState<Period>("1");
  const blocked = useBlocked();
  const [reportUser, setReportUser] = useState<string | null>(null);
  const [person, setPerson] = useState<Crew["leaderboard"][number] | null>(null);
  const [crew, setCrew] = useState<Crew | null>(() => mem.crew ?? null);
  const [cheered, setCheered] = useState<Set<string>>(() => mem.cheered ?? new Set());
  const [cheering, setCheering] = useState<string | null>(null);
  const [error, setError] = useState("");
  // 0149: yesterday's goal hits for the empty morning board. null = loading or failed (falls back to the "New day" line).
  const [yesterday, setYesterday] = useState<YesterdayRow[] | null>(() => mem.yesterday ?? null);
  useEffect(() => { browserSupabase.rpc("get_crew_yesterday").then(({ data, error }) => { if (!error && Array.isArray(data)) setYesterday(data as YesterdayRow[]); }); }, []);
  const [sheet, setSheet] = useState<null | "add" | "create" | "join">(null);
  const [myGroups, setMyGroups] = useState<GroupSummary[] | null>(() => mem.groups ?? null);
  const [invites, setInvites] = useState<GroupInvite[]>(() => mem.invites ?? []);
  const router = useRouter();
  useEffect(() => { mem.tab = picked; if (crew && period === "1") mem.crew = crew; mem.cheered = cheered; if (yesterday) mem.yesterday = yesterday; if (myGroups) mem.groups = myGroups; mem.invites = invites; }, [picked, crew, period, cheered, yesterday, myGroups, invites]);
  useEffect(() => { prefetchChallenges(); }, []);
  const loadGroups = useCallback(() => {
    fetchMyGroups().then(setMyGroups).catch(() => setMyGroups((g) => g ?? []));
    fetchGroupInvites().then(setInvites).catch(() => {});
  }, []);
  const [joinPrefill, setJoinPrefill] = useState("");
  const [addInvite, setAddInvite] = useState<string | null>(null);
  // Deep links (/social?tab=groups, /social?join=CODE) + groups list.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const code = normalizeCode(qs.get("join") ?? "");
    if (qs.get("tab") === "groups" || code) setTab("groups");
    else if (qs.get("tab") === "challenges") setTab("challenges"); // 0193: Home result card
    if (code) { setJoinPrefill(code); setSheet("join"); window.history.replaceState(null, "", "/social?tab=groups"); }
    // Friend invite link (0156): /social?add=username opens the add sheet on that person once Crew knows who you are.
    const add = qs.has("add") ? normalizeAddUsername(qs.get("add")) ?? "!" /* malformed: not-found copy */ : null;
    if (add) { setAddInvite(add); window.history.replaceState(null, "", "/social"); }
    loadGroups();
  }, [loadGroups]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const load = useCallback(async () => {
    try {
      const [c, ch] = await Promise.all([fetchCrew(Number(period), null), fetchMyCheersToday()]);
      setCrew(c); setCheered(ch);
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [period]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- refetch when filters change
  useEffect(() => { load(); }, [load]);

  // A request that arrives, or is answered from the bell, shows here right away.
  const { requests } = useInbox();
  const requestKey = requests.map((r) => r.ref).join();
  const lastKey = useRef(requestKey);
  useEffect(() => {
    if (lastKey.current === requestKey) return;
    lastKey.current = requestKey;
    void load(); loadGroups();
  }, [requestKey, load, loadGroups]);
  const challengeInvites = requests.filter((r) => r.kind === "challenge_invite").length;

  async function act(p: Promise<{ ok: boolean; error?: string }>, success: string) {
    const r = await p;
    if (!r.ok) { setError(r.error || "Something went wrong."); return false; }
    toast(success);
    await load();
    return true;
  }

  // Cheer only means "you hit today's goal", so it needs today's view and a visible 100% (0044).
  const canCheer = (p: { id: string; is_me: boolean; pct: number | null }) =>
    period === "1" && !p.is_me && p.pct != null && p.pct >= 100 && !!crew?.friends.some((f) => f.id === p.id);
  async function cheer(id: string, name: string) {
    if (cheering || cheered.has(id)) return;
    setCheering(id);
    const r = await cheerFriend(id);
    setCheering(null);
    if (r.ok || /already cheered/i.test(r.error ?? "")) { setCheered((s) => new Set(s).add(id)); if (r.ok) toast("Cheer sent"); }
    else toast(r.error || `Couldn't cheer ${name.split(" ")[0]}.`);
  }

  const myUsername = crew?.leaderboard.find((x) => x.is_me)?.username ?? null;
  // Your own link does nothing; anyone else's opens the sheet with them pre-searched.
  useEffect(() => {
    if (!addInvite || !crew) return;
    const t = setTimeout(() => {
      if (addInvite === myUsername?.toLowerCase()) setAddInvite(null);
      else { setTab("friends"); setSheet("add"); }
    }, 0);
    return () => clearTimeout(t);
  }, [addInvite, crew, myUsername]);

  const incoming = crew?.incoming.length ?? 0;
  const unreadGroups = myGroups?.reduce((n, g) => n + g.unread, 0) ?? 0;

  return (
    <div>
      <AppHeader title="Crew" subtitle="Friends, groups & challenges" right={<div className="flex gap-2"><ShareButton /></div>} />
      <div data-tour="crew crew-groups crew-challenges" className="mt-3"><Segmented kind="tabs" label="Social sections" value={tab} onChange={setTab} options={[{ value: "friends", label: incoming ? `Friends · ${incoming}` : "Friends" }, { value: "groups", label: unreadGroups + invites.length ? `Groups · ${unreadGroups + invites.length}` : "Groups" }, { value: "challenges", label: challengeInvites ? `Challenges · ${challengeInvites}` : "Challenges" }]} /></div>
      <p className="mt-3 flex items-center gap-2 text-[0.8125rem] text-ink-3">
        <Icon name={tab === "friends" ? "user" : tab === "groups" ? "crew" : "trophy"} size={14} />
        {tab === "friends" ? "Tap a friend to cheer, nudge or see their profile." : tab === "groups" ? "Teams with their own chat and leaderboard." : "Time-boxed races against friends."}
      </p>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}

      {!crew ? (
        !error && <PageLoader className="min-h-[40dvh]" />
      ) : tab === "friends" ? (
        <>
          {crew.incoming.length > 0 && (
            <div className="mt-4 space-y-2">
              {crew.incoming.map((r) => (
                <Card key={r.friendship_id} className="flex items-center gap-3 border-hydro/30 p-3 pl-4">
                  <Avatar name={r.display_name} url={r.avatar_url} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.display_name}</span><span className="block truncate text-[0.8125rem] text-ink-3">wants to be friends</span></span>
                  <Button size="sm" variant="secondary" onClick={() => act(respondFriendRequest(r.friendship_id, false), "Request declined")}>Decline</Button>
                  <Button size="sm" onClick={() => act(respondFriendRequest(r.friendship_id, true), `You and ${r.display_name} are friends`)}>Accept</Button>
                </Card>
              ))}
            </div>
          )}

          <div data-tour="crew-add" className="mt-4">
            <Button variant="primary" className="w-full" onClick={() => setSheet("add")}><Icon name="plus" size={18} /> Add friends</Button>
          </div>

          <div data-tour="crew-board" className="mt-4"><Segmented label="Leaderboard period" value={period} onChange={setPeriod} options={[{ value: "1", label: "Today" }, { value: "7", label: "Week" }]} /></div>

          {period === "1" && (() => { const rows = crew.leaderboard.filter((x) => !blocked.has(x.id)); return rows.length > 1 && rows.every((r) => !Number(r.oz)); })() && (
            <YesterdayStrip yesterday={yesterday} board={crew.leaderboard.filter((x) => !blocked.has(x.id))} onPick={setPerson} />
          )}
          <ol data-tour="crew-board" className="mt-4 space-y-2">
            {boardRows(crew.leaderboard.filter((x) => !blocked.has(x.id))).map((p, i, rows) => { const unranked = rows.every((r) => !Number(r.oz)); const rank = unranked ? "" : tieRanks(rows.map(rankScore))[i]; return (
              <li key={p.id} className="relative">
                <button type="button" disabled={p.is_me} onClick={() => setPerson(p)}
                  className={`flex w-full items-center gap-3 rounded-[20px] border py-3 pl-4 text-left transition enabled:active:scale-[0.99] ${canCheer(p) ? "pr-[88px]" : "pr-4"} ${p.is_me ? "border-hydro/40 bg-hydro/[0.06]" : "border-line bg-surface"}`}>
                  {unranked ? null : rank === "1" && p.pct != null && p.pct > 0 && rows.length > 1 ? <Moji name="crown" size={26} title="Leader" /> : <span className={`num w-[26px] text-center font-bold text-ink-3 ${rank.startsWith("T") ? "text-[0.8125rem]" : "text-[1.25rem]"}`}>{rank}</span>}
                  <Avatar name={p.display_name} url={p.avatar_url} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-semibold">{p.display_name}{p.is_me && <span className="ml-1.5 text-ink-3">(you)</span>}</span>
                    <span className="block truncate text-[0.8125rem] text-ink-3">{p.oz == null ? "Totals hidden" : `${fmtOz(p.oz)} oz · @${p.username}`}</span>
                  </span>
                  {p.pct != null && (
                    <Dial value={p.pct / 100} size={46} stroke={5} color={p.pct >= 100 ? "var(--good)" : "var(--hydro)"}>
                      <span className="num text-[13px] font-bold">{p.pct}%</span>
                    </Dial>
                  )}
                </button>
                {canCheer(p) && (
                  <button type="button" onClick={() => cheer(p.id, p.display_name)} disabled={cheered.has(p.id) || cheering === p.id}
                    aria-label={cheered.has(p.id) ? `Cheered ${p.display_name}` : `Cheer ${p.display_name}`}
                    className="absolute right-2 top-1/2 grid h-11 w-[76px] -translate-y-1/2 place-items-center">
                    <span className={`flex h-9 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-bold transition active:scale-95 ${cheered.has(p.id) ? "bg-good/10 text-good" : "bg-[var(--good-ink)] text-white"}`}>
                      {cheered.has(p.id) ? <Icon name="check" size={16} /> : "Cheer"}
                    </span>
                  </button>
                )}
              </li>
            ); })}
          </ol>

          {crew.friends.length === 0 && (
            <Card className="mt-4">
              <EmptyState moji="crew" title="Hydration is better with friends" body="Send a link to race a friend every day. Already on Fathom? Search by name."
                action={<div className="flex flex-col items-center gap-1">
                  <InviteButton username={myUsername} />
                  <button type="button" className="h-11 px-4 text-[0.875rem] font-semibold text-ink-2" onClick={() => setSheet("add")}>Search by name</button>
                </div>} />
            </Card>
          )}

          {crew.outgoing.length > 0 && (
            <>
              <SectionHeader title="Waiting on" />
              <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
                {crew.outgoing.map((f) => (
                  <div key={f.friendship_id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={f.display_name} url={f.avatar_url} size={36} />
                    <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{f.username ? `@${f.username}` : f.display_name}</span>
                    <button type="button" className="text-[0.8125rem] text-ink-3" onClick={() => act(removeFriendship(f.friendship_id), "Request canceled")}>Cancel</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : tab === "challenges" ? (
        <ChallengesTab refresh={requestKey} friends={crew.friends} onAddFriend={() => setSheet("add")} />
      ) : (
        <>
          {invites.length > 0 && (
            <div className="mt-5 space-y-2">
              {invites.map((inv) => (
                <div key={inv.id} className="flex items-center gap-3 rounded-[20px] border border-hydro/40 bg-hydro/[0.06] px-4 py-3">
                  <Avatar name={inv.name} url={inv.photo_url} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-semibold">{inv.name}</span>
                    <span className="block truncate text-[0.8125rem] text-ink-3">{inv.inviter} invited you · {inv.member_count} {inv.member_count === 1 ? "member" : "members"}</span>
                  </span>
                  <button type="button" onClick={async () => { setInvites((l) => l.filter((x) => x.id !== inv.id)); await respondGroupInvite(inv.id, false); }}
                    className="h-9 shrink-0 rounded-full px-3 text-[0.8125rem] font-semibold text-ink-3">Decline</button>
                  <button type="button" onClick={async () => {
                    const r = await respondGroupInvite(inv.id, true);
                    if (!r.ok) { toast(r.error || "Couldn't join."); loadGroups(); return; }
                    toast(`Joined ${r.name}`); router.push(`/groups/${r.group_id}`);
                  }} className="h-9 shrink-0 rounded-full bg-hydro px-4 text-[0.8125rem] font-bold text-white active:scale-95">Join</button>
                </div>
              ))}
            </div>
          )}
          <div data-tour="crew-groups" className="mt-5 grid grid-cols-2 gap-3">
            <Button variant="primary" onClick={() => setSheet("create")}><Icon name="plus" size={18} /> New group</Button>
            <Button variant="secondary" onClick={() => setSheet("join")}>Join with code</Button>
          </div>
          {myGroups === null ? (
            !error && <PageLoader className="min-h-[30dvh]" />
          ) : myGroups.length === 0 ? (
            <Card className="mt-5"><EmptyState moji="crew" title="No groups yet" body="Start one for your team, office, or family. Chat, compete on weekly leaderboards and cheer each other on." /></Card>
          ) : (
            <div className="mt-5 space-y-3">
              {myGroups.map((g) => (
                <Link key={g.id} href={`/groups/${g.id}${g.unread ? "?tab=chat" : ""}`} className="block overflow-hidden rounded-[22px] border border-line bg-surface transition active:scale-[0.99]">
                  <div className="relative h-28">
                    {g.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- user-uploaded storage image
                      <img src={g.photo_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_20%,rgba(47,211,240,0.4),transparent_60%),radial-gradient(ellipse_at_85%_90%,rgba(124,58,237,0.35),transparent_60%)]">
                        <span className="num absolute right-4 top-1/2 -translate-y-1/2 text-[72px] font-bold leading-none text-white/[0.08]">{g.name.slice(0, 2).toUpperCase()}</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
                      <span className="min-w-0">
                        <span className="num block truncate text-[22px] font-bold uppercase leading-none tracking-wide text-white">{g.name}</span>
                        <span className="mt-1 flex items-center gap-1.5 text-[0.75rem] text-white/70"><Icon name="crew" size={13} />{g.member_count} {g.member_count === 1 ? "member" : "members"}{g.is_owner ? " · Owner" : ""}</span>
                      </span>
                      {g.unread > 0 && <span className="num grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-hydro px-1.5 text-[12px] font-bold text-white">{g.unread > 99 ? "99+" : g.unread}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 px-4 py-3">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-ink-3" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
                    <span className={`min-w-0 flex-1 truncate text-[0.8125rem] ${g.unread ? "font-medium text-ink" : "text-ink-3"}`}>
                      {g.last_message ? `${g.last_message.is_me ? "You" : (g.last_message.name ?? "Someone").split(" ")[0]}${g.last_message.kind === "system" ? " " : ": "}${g.last_message.is_me && g.last_message.kind === "system" ? g.last_message.body.replace(/\btheir\b/g, "your") : g.last_message.body}` : "No messages yet. Say hi."}
                    </span>
                    <Icon name="chevron" size={15} className="shrink-0 text-ink-3" />
                  </div>
                </Link>
              ))}
            </div>
          )}
          {myGroups && myGroups.length > 0 && <div className="mt-2"><WeeklyReset groups={myGroups} /></div>}
        </>
      )}

      <Sheet open={!!person} onClose={() => setPerson(null)} title={person?.display_name ?? ""}>
        {person && (() => {
          const f = crew?.friends.find((x) => x.id === person.id);
          return (
            <div className="flex flex-col items-center pb-2 text-center">
              <PersonHead key={person.id} person={person} />
              {person.pct != null && period === "1" && !person.is_me && !person.oz ? (
                <p className="mt-3 text-[0.9375rem] text-ink-2">Nothing logged yet today</p>
              ) : person.pct != null ? (
                <p className="mt-3 text-[1rem]"><span className="num text-[28px] font-bold">{person.pct}%</span> <span className="text-ink-2">of goal · {fmtOz(person.oz ?? 0)} oz {period === "1" ? "today" : `in ${period} days`}</span></p>
              ) : <p className="mt-3 text-[0.9375rem] text-ink-2">Keeps their totals private.</p>}
              {!person.is_me && (
                <Link href={`/friends/${person.id}`} className="mt-6 inline-flex min-h-14 w-full select-none items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-6 py-2 text-[1rem] font-semibold text-ink transition active:scale-[0.97]">
                  View profile <Icon name="chevron" size={16} />
                </Link>
              )}
              {f && (
                <div className="mt-2 w-full space-y-2">
                  {person.pct == null ? null : canCheer(person) ? (
                    <Button size="lg" className="w-full" loading={cheering === f.id} disabled={cheered.has(f.id)} onClick={() => cheer(f.id, f.display_name)}>
                      {cheered.has(f.id) ? <><Icon name="check" size={18} /> Cheered</> : <><Moji name="party" size={22} /> Cheer {f.display_name.split(" ")[0]}</>}
                    </Button>
                  ) : (
                    <Button size="lg" className="w-full" onClick={async () => { const r = await nudgeFriend(f.id); if (r.ok) { toast(`Nudged ${f.display_name}`); setPerson(null); } else toast(r.error || "Couldn't nudge."); }}>Nudge to drink</Button>
                  )}
                  {person.pct != null && !canCheer(person) && <p className="text-balance text-[0.8125rem] text-ink-3">During their quiet hours, nudges show in the app without a notification.</p>}
                  <button type="button" className="mx-auto block h-11 px-4 text-[0.875rem] font-medium text-ink-3"
                    onClick={async () => { if (confirm(`Remove ${f.display_name} as a friend?`) && await act(removeFriendship(f.friendship_id), "Friend removed")) setPerson(null); }}>Remove friend</button>
                </div>
              )}
              {!person.is_me && (
                <button type="button" onClick={() => setReportUser(person.id)} className="mt-4 flex items-center gap-1.5 text-[0.875rem] font-medium text-ink-3">
                  <Icon name="flag" size={14} /> Report {person.display_name.split(" ")[0]}
                </button>
              )}
            </div>
          );
        })()}
      </Sheet>
      <ReportSheet open={!!reportUser} onClose={() => { setReportUser(null); setPerson(null); }} kind="user" targetUserId={reportUser ?? undefined} />

      <FriendSearchSheet open={sheet === "add"} invite={addInvite} onClose={() => { setSheet(null); setAddInvite(null); }} onChanged={() => { void load(); }} />

      <FormSheet open={sheet === "create"} onClose={() => setSheet(null)} title="New group" label="Group name" placeholder="e.g. Office Hydration League" cta="Create group" maxLength={40}
        onSubmit={async (v) => { const r = await createGroup(v); if (!r.ok) return r.error || "Couldn't create group."; toast(`Created · code ${r.join_code}`); await load(); loadGroups(); setTab("groups"); return null; }} />

      <FormSheet open={sheet === "join"} onClose={() => { setSheet(null); setJoinPrefill(""); }} title="Join a group" label="Invite code" placeholder="8-character code" cta="Join" maxLength={200} normalize={normalizeCode} prefill={joinPrefill}
        onSubmit={async (v) => { const r = await joinGroup(v); if (!r.ok) return r.error || "Couldn't join."; toast(`Joined ${r.name}`); loadGroups(); if (r.id) router.push(`/groups/${r.id}`); else await load(); return null; }} />

    </div>
  );
}

/** Top of the person sheet: photo, username and level. Someone who keeps their totals private (no pct) shows no level. */
function PersonHead({ person }: { person: Crew["leaderboard"][number] }) {
  const { id } = person, shares = person.pct != null;
  const [profile, setProfile] = useState(() => cachedFriendProfile(id));
  const [loading, setLoading] = useState(shares && !profile);
  useEffect(() => {
    if (!shares) return;
    let live = true;
    // The level is an extra here, so if it can't load the rest of the sheet still works without it.
    fetchFriendProfile(id).then((p) => { if (live) setProfile(p); }).catch(() => {}).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, shares]);
  const level = shares ? friendLevel(profile)?.level ?? null : null;
  return (
    <>
      {shares ? <AvatarLevel name={person.display_name} url={person.avatar_url} info={level} size={88} /> : <Avatar name={person.display_name} url={person.avatar_url} size={88} />}
      {(level || loading) && <p className="mt-3 min-h-6 text-[1.0625rem] font-semibold">{level && `Level ${level.level} · ${level.title}`}</p>}
      {person.username && <p className={`${level || loading ? "mt-0.5" : "mt-3"} text-[0.875rem] text-ink-3`}>@{person.username}</p>}
    </>
  );
}

/** Invite codes are 8 letters/digits. Accepts a pasted code with spaces/dashes, a full invite message or a ?join= link. */
function normalizeCode(v: string) {
  const m = v.match(/[?&]join=([a-z0-9]{8})/i) ?? v.match(/\bcode\s+([a-z0-9]{8})\b/i);
  return (m ? m[1] : v.replace(/[^a-z0-9]/gi, "")).toUpperCase().slice(0, 8);
}

function FormSheet({ open, onClose, title, label, placeholder, cta, maxLength, onSubmit, upper, normalize, prefill }: {
  open: boolean; onClose: () => void; title: string; label: string; placeholder: string; cta: string; maxLength: number;
  onSubmit: (v: string) => Promise<string | null>; upper?: boolean; normalize?: (v: string) => string; prefill?: string;
}) {
  const [value, setValue] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fill in a code from an invite link
  useEffect(() => { if (open && prefill) setValue(prefill); }, [open, prefill]);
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

/** Highest % first. 0110: before anyone logs, ranks mean nothing. All-zero boards drop them and list you first, then by name. */
function boardRows<T extends { pct: number | null; oz?: number | null; is_me: boolean; display_name: string }>(rows: T[]): T[] {
  if (!rows.every((r) => !Number(r.oz))) return byRank(rows); // oz, not the floored pct (0173)
  return [...rows].sort((a, b) => Number(b.is_me) - Number(a.is_me) || a.display_name.localeCompare(b.display_name));
}

// ---------------------------------------------------------------- Yesterday strip (0149)
type BoardPerson = Crew["leaderboard"][number];
/** Goal hits only (no amounts, compliance 0078/0123), people who hit first in the order they hit. */
function YesterdayStrip({ yesterday, board, onPick }: { yesterday: YesterdayRow[] | null; board: BoardPerson[]; onPick: (p: BoardPerson) => void }) {
  const byId = new Map(board.map((p) => [p.id, p]));
  const rows = (yesterday ?? []).filter((y) => byId.has(y.id));
  if (!yesterday || rows.length < 2) return <p className="mt-3 text-[0.8125rem] text-ink-3">New day. First to log takes the lead.</p>;
  const hit = rows.filter((y) => y.hit).sort((a, b) => Date.parse(a.hit_at ?? "") - Date.parse(b.hit_at ?? ""));
  const n = hit.length, m = rows.length;
  const line = n === m ? "Everyone hit their goal" : n === 0 ? "A fresh start for everyone" : `${n} of ${m} hit their goal`;
  const shown = hit.slice(0, 5);
  return (
    <div className="mt-3 rounded-[20px] border border-line bg-surface/90 p-4 backdrop-blur-xl">
      <div role="text" aria-label={`Yesterday, ${line}`}>
        <p aria-hidden className="caps text-[0.625rem] text-ink-3">Yesterday</p>
        <p aria-hidden className="mt-0.5 text-[0.9375rem] font-semibold">{line}</p>
      </div>
      {n > 0 && (
        <div className="mt-2.5 flex items-center pl-1.5">
          {shown.map((y, i) => { const p = byId.get(y.id)!; return (
            <button key={y.id} type="button" disabled={p.is_me} onClick={() => onPick(p)} aria-label={`${p.is_me ? "You" : p.display_name}, hit goal`} style={{ zIndex: shown.length - i }}
              className="relative -ml-1.5 rounded-full ring-2 ring-white/90 transition enabled:active:scale-95">
              <Avatar name={p.display_name} url={p.avatar_url} size={28} />
              <span className="absolute -bottom-1 -right-1"><Moji name="check" size={12} /></span>
            </button>
          ); })}
          {n > shown.length && <span className="num ml-2 text-[0.8125rem] font-semibold text-ink-2">+{n - shown.length}</span>}
        </div>
      )}
      <p className="mt-2.5 text-[0.8125rem] text-ink-3">First to log today takes the lead.</p>
    </div>
  );
}

function InviteButton({ username }: { username: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button onClick={async () => { if ((await shareFriendInvite(username)) === "copied") { setCopied(true); setTimeout(() => setCopied(false), 1600); } }}>
      <CopyFlash copied={copied} label="Link copied"><Icon name="mail" size={18} /> Invite a friend</CopyFlash>
    </Button>
  );
}
