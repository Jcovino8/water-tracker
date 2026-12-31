"use client";

// The top of Crew: where you stand and the one thing to do next, then the leaderboard.
import Link from "next/link";
import { useState } from "react";
import { ordinal, tieRanks } from "@/components/challenges";
import { CrewCard, CrewLink } from "@/components/crew-card";
import { Moji } from "@/components/tallymoji";
import { Avatar, Button, Card, Dial, Icon, Segmented } from "@/components/ui";
import type { YesterdayRow } from "@/lib/crew-mem";
import { byRank, rankScore } from "@/lib/groups";
import { fmtOz, type Crew } from "@/lib/tally";

export type BoardPerson = Crew["leaderboard"][number];
export type Period = "1" | "7";

const first = (p: { display_name: string }) => p.display_name.split(" ")[0];
/** Before anyone logs, ranks mean nothing (0110). oz, not the floored pct (0173). */
const nobodyLogged = (rows: BoardPerson[]) => rows.every((r) => !Number(r.oz));

/** Your place today and one next step. The step never asks for more than your own goal: past it, the next step is about friends. */
export function CrewHero({ rows, toCheer, cheering, onCheer, onChallenge }: {
  rows: BoardPerson[]; toCheer: BoardPerson[]; cheering: boolean; onCheer: () => void; onChallenge?: () => void;
}) {
  const me = rows.find((r) => r.is_me);
  if (!me) return null;
  const pct = me.pct ?? 0, goal = me.goal_oz ?? 0, done = pct >= 100;
  const board = byRank(rows.filter((r) => r.pct != null));
  const place = tieRanks(board.map(rankScore))[board.findIndex((r) => r.is_me)] ?? null;
  const fresh = nobodyLogged(rows);
  const rank = Number(place?.replace("T-", "")), tied = !!place?.startsWith("T-");
  const title = fresh ? "A new day" : !place || !me.oz ? "You're not on the board yet" : tied ? `Tied for ${ordinal(rank)} of ${board.length}` : rank === 1 ? "You're in the lead" : `You're ${ordinal(rank)} of ${board.length}`;

  // The closest person ahead of you who hasn't hit their goal. Percents are whole numbers, so passing means one more.
  const ahead = board.filter((r) => !r.is_me && (r.pct ?? 0) >= pct && (r.pct ?? 0) < 99 && Number(r.oz) > 0).at(-1);
  const toPass = ahead && goal ? Math.max(1, Math.ceil(((ahead.pct ?? 0) + 1) / 100 * goal - (me.oz ?? 0))) : 0;
  const toGoal = Math.max(1, Math.ceil(goal - (me.oz ?? 0)));
  const names = toCheer.length === 1 ? first(toCheer[0]) : toCheer.length === 2 ? `${first(toCheer[0])} and ${first(toCheer[1])}` : `${toCheer.length} friends`;
  const line = fresh ? "First to log takes the lead."
    : done ? (toCheer.length ? `Goal done. ${names} hit ${toCheer.length === 1 ? "their goal" : "theirs"} too.` : "Goal done. Nice work.")
    : !goal ? "Log a drink to move up."
    : toPass && toPass < toGoal ? `${fmtOz(toPass)} oz to pass ${first(ahead!)}` : `${fmtOz(toGoal)} oz to finish your goal`;

  return (
    <Card className="mt-4 p-4">
      <div className="flex items-center gap-4">
        <Dial value={pct / 100} size={72} stroke={7} color={done ? "var(--good)" : "var(--hydro)"}><span className="num text-[20px] font-bold">{pct}%</span></Dial>
        <div className="min-w-0 flex-1">
          <p className="text-[1.125rem] font-semibold leading-tight">{title}</p>
          <p className="mt-1 text-[0.9375rem] leading-snug text-ink-2">{line}</p>
        </div>
      </div>
      {!done ? (
        <Link href="/manual-log" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-full bg-hydro text-[0.9375rem] font-semibold text-white transition active:scale-[0.98]"><Icon name="plus" size={18} /> Log a drink</Link>
      ) : toCheer.length ? (
        <Button variant="hydro" className="mt-4 w-full" loading={cheering} onClick={onCheer}>Cheer {toCheer.length > 2 ? `all ${toCheer.length}` : names}</Button>
      ) : onChallenge ? (
        <Button variant="secondary" className="mt-4 w-full" onClick={onChallenge}>Start a challenge</Button>
      ) : null}
    </Card>
  );
}

const SHORT = 5;
export function CrewBoard({ rows, period, onPeriod, onPick, onAdd, yesterday, canCheer, cheered, cheering, onCheer }: {
  rows: BoardPerson[] | null; period: Period; onPeriod: (p: Period) => void; onPick: (p: BoardPerson) => void; onAdd: () => void;
  yesterday: YesterdayRow[] | null; canCheer: (p: BoardPerson) => boolean; cheered: Set<string>; cheering: string | null; onCheer: (p: BoardPerson) => void;
}) {
  const [all, setAll] = useState(false);
  const fresh = !!rows && nobodyLogged(rows);
  const sorted = !rows ? [] : fresh ? [...rows].sort((a, b) => Number(b.is_me) - Number(a.is_me) || a.display_name.localeCompare(b.display_name)) : byRank(rows);
  const ranks = fresh ? [] : tieRanks(sorted.map(rankScore));
  const long = sorted.length > SHORT + 1;
  // The short list is the leaders plus you, wherever you are.
  const shown = sorted.map((p, i) => ({ p, i })).filter(({ p, i }) => all || !long || i < SHORT || p.is_me);
  const cheers = shown.some(({ p }) => canCheer(p));

  return (
    <section data-tour="crew-board" aria-labelledby="crew-board-title">
      <div className="mb-3 mt-7 flex items-center justify-between px-1">
        <h2 id="crew-board-title" className="caps text-[0.8125rem] text-ink">Leaderboard</h2>
        <Segmented label="Leaderboard period" className="w-40" value={period} onChange={onPeriod} options={[{ value: "1", label: "Today" }, { value: "7", label: "Week" }]} />
      </div>
      <CrewCard
        left={long ? <CrewLink quiet aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? "Show less" : `See all ${sorted.length}`}</CrewLink> : undefined}
        action={<CrewLink data-tour="crew-add" onClick={onAdd}><Icon name="plus" size={16} /> Add friends</CrewLink>}>
        {fresh && period === "1" && <Yesterday yesterday={yesterday} board={sorted} />}
        {!rows ? <div aria-hidden className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-10 rounded-[12px]" />)}</div> : (
          <ol className="py-1.5">
            {shown.map(({ p, i }, at) => {
              const rank = ranks[i]?.replace("T-", "") ?? "", pct = p.pct, hit = pct != null && pct >= 100, sent = cheered.has(p.id);
              return (
                <li key={p.id} className={`relative ${p.is_me ? "bg-hydro/10" : ""} ${at > 0 && shown[at - 1].i !== i - 1 ? "border-t border-dashed border-ink/20" : ""}`}>
                  <button type="button" disabled={p.is_me} onClick={() => onPick(p)}
                    className={`flex min-h-[60px] w-full items-center gap-3 py-2 pl-4 text-left transition enabled:active:bg-ink/5 ${cheers ? "pr-[92px] max-[359px]:pr-14" : "pr-4"}`}>
                    {!fresh && (rank === "1" && Number(p.oz) > 0 && sorted.length > 1
                      ? <span className="grid w-6 shrink-0 place-items-center"><Moji name="crown" size={22} title="1st" /></span>
                      : <span className="num w-6 shrink-0 text-center text-[1.0625rem] font-bold text-ink-3">{rank}</span>)}
                    <Avatar name={p.display_name} url={p.avatar_url} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[0.9375rem] font-semibold">{p.is_me ? "You" : p.display_name}</span>
                        {pct != null ? <span className={`num shrink-0 text-[1.0625rem] font-bold ${hit ? "text-good" : ""}`}>{pct}%</span> : <span className="flex shrink-0 items-center gap-1 text-[0.8125rem] text-ink-3"><Icon name="lock" size={12} /> Private</span>}
                      </span>
                      {pct != null && <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, pct)}%`, background: hit ? "var(--good)" : "var(--hydro)" }} /></span>}
                    </span>
                  </button>
                  {canCheer(p) && (
                    <button type="button" onClick={() => onCheer(p)} disabled={sent || cheering === p.id} aria-label={sent ? `Cheered ${p.display_name}` : `Cheer ${p.display_name}`}
                      className="absolute right-2 top-1/2 grid h-11 w-[76px] -translate-y-1/2 place-items-center max-[359px]:right-1 max-[359px]:w-11">
                      <span className={`flex h-8 items-center rounded-full px-3 max-[359px]:px-1.5 text-[0.8125rem] font-semibold transition active:scale-95 ${sent ? "text-good" : "bg-good/15 text-good"}`}>{sent ? <Icon name="check" size={16} /> : <><span className="max-[359px]:hidden">Cheer</span><Moji name="party" size={20} className="hidden max-[359px]:block" /></>}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </CrewCard>
    </section>
  );
}

/** Yesterday's goal hits on a morning board nobody has logged on yet (0149). No amounts (compliance 0078/0123). */
function Yesterday({ yesterday, board }: { yesterday: YesterdayRow[] | null; board: BoardPerson[] }) {
  const byId = new Map(board.map((p) => [p.id, p]));
  const rows = (yesterday ?? []).filter((y) => byId.has(y.id));
  if (rows.length < 2) return null;
  const hit = rows.filter((y) => y.hit).sort((a, b) => Date.parse(a.hit_at ?? "") - Date.parse(b.hit_at ?? ""));
  const line = hit.length === rows.length ? "everyone hit their goal" : hit.length === 0 ? "nobody hit their goal" : `${hit.length} of ${rows.length} hit their goal`;
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
      <p className="min-w-0 flex-1 text-[0.875rem] text-ink-2"><span className="font-semibold text-ink">Yesterday,</span> {line}</p>
      <span aria-hidden className="flex shrink-0 pl-1.5">
        {hit.slice(0, 4).map((y) => <span key={y.id} className="-ml-1.5 rounded-full ring-2 ring-white/90"><Avatar name={byId.get(y.id)!.display_name} url={byId.get(y.id)!.avatar_url} size={24} /></span>)}
      </span>
    </div>
  );
}
