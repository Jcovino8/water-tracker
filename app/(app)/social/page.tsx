"use client";
import { AppHeader, RequestsRow } from "@/components/inbox";

import { ReportSheet } from "@/components/report-sheet";
import { useTourOpen } from "@/components/app-tour";
import { useInbox } from "@/lib/inbox";
import { useBlocked } from "@/lib/blocks";
import { crewMem, type YesterdayRow } from "@/lib/crew-mem";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ResetCountdown, useStandings } from "@/components/weekly-reset";
import { FriendSearchSheet, shareFriendInvite } from "@/components/friend-search";
import { normalizeAddUsername } from "@/lib/pending-join";
import { fetchMyGroups, type GroupSummary } from "@/lib/groups";
import { useRouter } from "next/navigation";
import {
  createGroup, Crew, errorText, fetchCrew, fmtOz, joinGroup, removeFriendship,
} from "@/lib/tally";
import { PageLoader } from "@/components/fathom-logo";
import { Avatar, Button, CopyFlash, Card, EmptyState, Field, Icon, Notice, SectionHeader, Sheet, toast } from "@/components/ui";
import { Moji } from "@/components/tallymoji";
import { browserSupabase } from "@/lib/supabase-browser";
import { ChallengesSection, useChallenges } from "@/components/challenges";
import { CrewBoard, CrewHero, type Period } from "@/components/crew-board";
import { CrewCard, CrewEmpty, CrewLink } from "@/components/crew-card";
import { AvatarLevel } from "@/components/level";
import { cachedFriendProfile, fetchFriendProfile, friendLevel } from "@/lib/friend-profile";
import { cheerFriend, fetchMyCheersToday, nudgeFriend } from "@/lib/tally";

// Kept across visits so coming back to Crew shows the last data instantly while it refreshes.
const mem = crewMem;

export default function CrewPage() {
  const touring = useTourOpen();
  const [period, setPeriod] = useState<Period>("1");
  const blocked = useBlocked();
  const [reportUser, setReportUser] = useState<string | null>(null);
  const [person, setPerson] = useState<Crew["leaderboard"][number] | null>(null);
  const [crew, setCrew] = useState<Crew | null>(() => mem.crew ?? null); // today
  const [week, setWeek] = useState<Crew | null>(() => mem.week ?? null);
  const [cheered, setCheered] = useState<Set<string>>(() => mem.cheered ?? new Set());
  const [cheering, setCheering] = useState<string | null>(null);
  const [error, setError] = useState("");
  // 0149: yesterday's goal hits for the empty morning board. null = loading or failed (falls back to the "New day" line).
  const [yesterday, setYesterday] = useState<YesterdayRow[] | null>(() => mem.yesterday ?? null);
  useEffect(() => { browserSupabase.rpc("get_crew_yesterday").then(({ data, error }) => { if (!error && Array.isArray(data)) setYesterday(data as YesterdayRow[]); }); }, []);
  const [sheet, setSheet] = useState<null | "add" | "create" | "join" | "sent">(null);
  const [myGroups, setMyGroups] = useState<GroupSummary[] | null>(() => mem.groups ?? null);
  const places = useStandings(myGroups);
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  useEffect(() => { if (crew) mem.crew = crew; if (week) mem.week = week; mem.cheered = cheered; if (yesterday) mem.yesterday = yesterday; if (myGroups) mem.groups = myGroups; }, [crew, week, cheered, yesterday, myGroups]);
  const loadGroups = useCallback(() => {
    fetchMyGroups().then(setMyGroups).catch(() => setMyGroups((g) => g ?? []));
  }, []);
  const [joinPrefill, setJoinPrefill] = useState("");
  const goTo = useRef<string | null>(null); // the section a link asked for
  const [addInvite, setAddInvite] = useState<string | null>(null);
  // Deep links (/social?tab=groups, /social?join=CODE) + groups list.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const code = normalizeCode(qs.get("join") ?? "");
    if (qs.get("tab") === "groups" || code) goTo.current = "crew-groups";
    else if (qs.get("tab") === "challenges") goTo.current = "crew-challenges"; // 0193: Home result card
    if (code) { setJoinPrefill(code); setSheet("join"); window.history.replaceState(null, "", "/social?tab=groups"); }
    // Friend invite link (0156): /social?add=username opens the add sheet on that person once Crew knows who you are.
    const add = qs.has("add") ? normalizeAddUsername(qs.get("add")) ?? "!" /* malformed: not-found copy */ : null;
    if (add) { setAddInvite(add); window.history.replaceState(null, "", "/social"); }
    loadGroups();
  }, [loadGroups]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const load = useCallback(async () => {
    try {
      const [c, ch] = await Promise.all([fetchCrew(1, null), fetchMyCheersToday()]);
      setCrew(c); setCheered(ch);
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => { if (period === "7") fetchCrew(7, null).then(setWeek).catch((e) => setError(errorText(e))); }, [period, crew]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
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
  const challenges = useChallenges(requestKey);

  // Once everything above it has its height, scroll to the section a link asked for.
  const loaded = !!crew && !!myGroups && !!challenges.list;
  useEffect(() => {
    if (!loaded || !goTo.current) return;
    const id = goTo.current; goTo.current = null;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
  }, [loaded]);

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

  const visible = (c: Crew | null) => c?.leaderboard.filter((x) => !blocked.has(x.id)) ?? null;
  const today = visible(crew) ?? [];
  const alone = !!crew && crew.friends.length === 0 && today.length < 2;
  const toCheer = today.filter((p) => !p.is_me && p.pct != null && p.pct >= 100 && !cheered.has(p.id) && !!crew?.friends.some((f) => f.id === p.id));
  async function cheerAll() {
    if (cheering) return;
    setCheering("all");
    const sent: string[] = [];
    for (const p of toCheer) { const r = await cheerFriend(p.id); if (r.ok || /already cheered/i.test(r.error ?? "")) sent.push(p.id); }
    setCheering(null);
    setCheered((s) => new Set([...s, ...sent]));
    toast(!sent.length ? "Couldn't send that. Try again." : sent.length < toCheer.length ? `Sent ${sent.length} of ${toCheer.length} cheers` : sent.length === 1 ? "Cheer sent" : `${sent.length} cheers sent`);
  }

  const myUsername = crew?.leaderboard.find((x) => x.is_me)?.username ?? null;
  // Your own link does nothing; anyone else's opens the sheet with them pre-searched.
  useEffect(() => {
    if (!addInvite || !crew) return;
    const t = setTimeout(() => {
      if (addInvite === myUsername?.toLowerCase()) setAddInvite(null);
      else setSheet("add");
    }, 0);
    return () => clearTimeout(t);
  }, [addInvite, crew, myUsername]);

  return (
    <div>
      <AppHeader title="Crew" subtitle="Friends, challenges & groups" />
      {!touring && <RequestsRow />}
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}

      {!crew ? (
        !error && <PageLoader className="min-h-[40dvh]" />
      ) : (
        <>
          {alone ? (
            <div data-tour="crew crew-board crew-add">
              <Card className="mt-4">
                <EmptyState moji="crew" title="Hydration is better with friends" body="Race a friend to your goals every day. Send them a link to get started."
                  action={<div className="flex flex-col items-center gap-1">
                    <InviteButton username={myUsername} />
                    <button type="button" className="h-11 px-4 text-[0.875rem] font-semibold text-ink-2" onClick={() => setSheet("add")}>Search by name</button>
                  </div>} />
              </Card>
            </div>
          ) : (
            <>
              <div data-tour="crew"><CrewHero rows={today} toCheer={toCheer} cheering={!!cheering} onCheer={cheerAll}
                onChallenge={crew.friends.length && challenges.list && !challenges.list.some((c) => !c.finished) ? () => setCreating(true) : undefined} /></div>
              <CrewBoard rows={period === "1" ? today : visible(week)} period={period} onPeriod={setPeriod} onPick={setPerson} onAdd={() => setSheet("add")}
                yesterday={yesterday} canCheer={canCheer} cheered={cheered} cheering={cheering} onCheer={(p) => cheer(p.id, p.display_name)} />
            </>
          )}
          {crew.outgoing.length > 0 && (
            <button type="button" aria-haspopup="dialog" onClick={() => setSheet("sent")} className="mx-auto mt-1 flex h-11 items-center gap-1 px-4 text-[0.8125rem] text-ink-2">
              {crew.outgoing.length} friend {crew.outgoing.length === 1 ? "request" : "requests"} sent <Icon name="chevron" size={13} />
            </button>
          )}

          <ChallengesSection friends={crew.friends} challenges={challenges} creating={creating} onCreate={setCreating} onAddFriend={() => setSheet("add")} />

          <section id="crew-groups" data-tour="crew-groups" className="scroll-mt-4">
            <SectionHeader title="Groups" action={myGroups?.length ? <ResetCountdown /> : undefined} />
            <CrewCard left={<CrewLink quiet onClick={() => setSheet("join")}>Join with code</CrewLink>} action={<CrewLink onClick={() => setSheet("create")}><Icon name="plus" size={16} /> New group</CrewLink>}>
              {myGroups === null ? <div aria-hidden className="p-4"><div className="skeleton h-10 rounded-[12px]" /></div>
                : myGroups.length === 0 ? <CrewEmpty moji="party" title="Start a group" body="A shared chat and weekly leaderboard for your team, office or family." />
                : (
                  <ul className="divide-y divide-line">
                    {myGroups.map((g) => (
                      <li key={g.id}>
                        <Link href={`/groups/${g.id}${g.unread ? "?tab=chat" : ""}`} className="flex min-h-[68px] items-center gap-3 px-4 py-3 transition active:bg-ink/5">
                          <Avatar name={g.name} url={g.photo_url} size={44} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.9375rem] font-semibold">{g.name}</span>
                            <span className={`block truncate text-[0.8125rem] ${g.unread ? "font-medium text-ink" : "text-ink-2"}`}>
                              {g.unread && g.last_message ? lastMessage(g.last_message) : places[g.id] ?? (g.member_count < 2 ? "Invite friends to compete" : `${g.member_count} members`)}
                            </span>
                          </span>
                          {g.unread > 0 ? <span aria-label={`${g.unread} unread`} className="num grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-hydro px-1.5 text-[12px] font-bold text-white">{g.unread > 99 ? "99+" : g.unread}</span> : <Icon name="chevron" size={15} className="shrink-0 text-ink-3" />}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
            </CrewCard>
          </section>
        </>
      )}

      <Sheet open={sheet === "sent"} onClose={() => setSheet(null)} title="Requests sent">
        <div className="divide-y divide-line pb-2">
          {crew?.outgoing.length ? crew.outgoing.map((f) => (
            <div key={f.friendship_id} className="flex items-center gap-3 py-2">
              <Avatar name={f.display_name} url={f.avatar_url} size={36} />
              <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{f.username ? `@${f.username}` : f.display_name}</span>
              <button type="button" className="h-11 px-2 text-[0.875rem] font-medium text-ink-2" onClick={() => act(removeFriendship(f.friendship_id), "Request canceled")}>Cancel</button>
            </div>
          )) : <p className="py-6 text-center text-[0.875rem] text-ink-2">No requests waiting.</p>}
        </div>
      </Sheet>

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
        onSubmit={async (v) => { const r = await createGroup(v); if (!r.ok) return r.error || "Couldn't create group."; toast(`Created · code ${r.join_code}`); await load(); loadGroups(); return null; }} />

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

function lastMessage(m: NonNullable<GroupSummary["last_message"]>) {
  const who = m.is_me ? "You" : (m.name ?? "Someone").split(" ")[0];
  return m.kind === "system" ? `${who} ${m.is_me ? m.body.replace(/\btheir\b/g, "your") : m.body}` : `${who}: ${m.body}`;
}

function InviteButton({ username }: { username: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button onClick={async () => { if ((await shareFriendInvite(username)) === "copied") { setCopied(true); setTimeout(() => setCopied(false), 1600); } }}>
      <CopyFlash copied={copied} label="Link copied"><Icon name="mail" size={18} /> Invite a friend</CopyFlash>
    </Button>
  );
}
