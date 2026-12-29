import type { GroupInvite, GroupSummary } from "@/lib/groups";
import type { Crew } from "@/lib/tally";

export type CrewTab = "friends" | "groups" | "challenges";
export type YesterdayRow = { id: string; hit: boolean; hit_at: string | null };

/** Crew's last data, in memory: shown instantly when you come back while it refreshes. Sign-out reloads the app, which clears it. */
export const crewMem: { tab?: CrewTab; crew?: Crew; cheered?: Set<string>; yesterday?: YesterdayRow[]; groups?: GroupSummary[]; invites?: GroupInvite[] } = {};
