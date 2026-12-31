import { track } from "@/lib/analytics";
import { browserSupabase as sb } from "@/lib/supabase-browser";
import { errorText } from "@/lib/errors";

export type GroupPeriod = "today" | "week";
export type GroupSummary = {
  id: string; name: string; description: string | null; photo_url: string | null; join_code: string;
  is_owner: boolean; member_count: number; unread: number;
  last_message: { body: string; kind: "text" | "system"; name: string | null; is_me: boolean } | null;
};
export type GroupMember = {
  id: string; username: string | null; display_name: string; avatar_url: string | null; role: "owner" | "member";
  is_me: boolean; visible: boolean; oz: number | null; goal_oz: number | null; pct: number | null; goal_days: number | null; today_pct: number | null;
};
export type GroupDetail = {
  group: { id: string; name: string; description: string | null; photo_url: string | null; join_code: string; is_owner: boolean; member_count: number; created_at: string };
  period: GroupPeriod; start: string; today: string; days: number; members: GroupMember[];
};
export type GroupMessage = { id: string; group_id: string; user_id: string | null; kind: "text" | "system"; body: string; meta: { type?: string; oz?: number; goal?: number }; created_at: string; pending?: boolean };

type Rankable = { pct: number | null; oz?: number | null };
/** Boards rank by the % shown, past 100 too (132% beats 110%). Same % ties (0158); a half point for any oz so a sub-1% log
 *  still outranks nobody (0173). Null = totals hidden, no rank. */
export const rankScore = (m: Rankable) => (m.pct == null ? null : m.pct + (Number(m.oz) > 0 ? 0.5 : 0));
/** Highest % first, hidden totals last. The server caps at 100% when it sorts, so boards re-sort here; ties keep its order. */
export const byRank = <T extends Rankable>(rows: T[]): T[] => [...rows].sort((a, b) => (rankScore(b) ?? -1) - (rankScore(a) ?? -1));

type Ok = { ok: boolean; error?: string };

export async function fetchMyGroups(): Promise<GroupSummary[]> {
  const { data, error } = await sb.rpc("get_my_groups");
  if (error) throw error;
  return (data ?? []) as GroupSummary[];
}
export async function fetchGroup(id: string, period: GroupPeriod): Promise<GroupDetail> {
  const { data, error } = await sb.rpc("get_group", { p_group_id: id, p_period: period });
  if (error) throw error;
  return data as GroupDetail;
}
export async function fetchMessages(groupId: string, before?: string): Promise<GroupMessage[]> {
  let q = sb.from("group_messages").select("id, group_id, user_id, kind, body, meta, created_at").eq("group_id", groupId).order("created_at", { ascending: false }).limit(60);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as GroupMessage[]).reverse();
}
export async function sendMessage(groupId: string, userId: string, body: string): Promise<GroupMessage> {
  const { data, error } = await sb.from("group_messages").insert({ group_id: groupId, user_id: userId, body: body.trim(), kind: "text" })
    .select("id, group_id, user_id, kind, body, meta, created_at").single();
  if (error) throw error;
  return data as GroupMessage;
}
export async function deleteMessage(id: string) {
  const { error } = await sb.from("group_messages").delete().eq("id", id);
  if (error) throw error;
}
export async function markGroupRead(groupId: string) {
  await sb.rpc("mark_group_read", { p_group_id: groupId });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("tally:groups-read"));
}
export async function updateGroup(groupId: string, patch: { name?: string; description?: string; photo_url?: string; clear_photo?: boolean }): Promise<Ok> {
  const { data, error } = await sb.rpc("update_social_group", {
    p_group_id: groupId, p_name: patch.name ?? null, p_description: patch.description ?? null, p_photo_url: patch.photo_url ?? null, p_clear_photo: !!patch.clear_photo,
  });
  if (error) throw error;
  return data as Ok;
}
export async function removeGroupMember(groupId: string, userId: string): Promise<Ok> {
  const { data, error } = await sb.rpc("remove_group_member", { p_group_id: groupId, p_user_id: userId });
  if (error) throw error;
  return data as Ok;
}

/** Group photos live in the uploader's own avatars folder (storage policy), prefixed "group-<id>-". */
export async function uploadGroupPhoto(groupId: string, blob: Blob): Promise<string> {
  const { data: s } = await sb.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("You're signed out.");
  const prefix = `group-${groupId}-`;
  const path = `${uid}/${prefix}${Date.now()}.jpg`;
  const { error } = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  const url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const r = await updateGroup(groupId, { photo_url: url });
  if (!r.ok) throw new Error(r.error || "Couldn't save the photo.");
  await removeGroupPhotos(groupId, path);
  return url;
}

/** Best-effort removal of this user's stored photos for a group (photo removed, or the group deleted), except `keep` (0172). */
export async function removeGroupPhotos(groupId: string, keep?: string): Promise<void> {
  try {
    const { data: s } = await sb.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return;
    const prefix = `group-${groupId}-`;
    const { data } = await sb.storage.from("avatars").list(uid, { limit: 100, search: prefix });
    const stale = (data ?? []).map((f) => `${uid}/${f.name}`).filter((p) => p !== keep && p.startsWith(`${uid}/${prefix}`));
    if (stale.length) await sb.storage.from("avatars").remove(stale);
  } catch { /* storage cleanup never blocks the action */ }
}

/** Live new/deleted messages for a group. Returns an unsubscribe function. */
export function subscribeMessages(groupId: string, onInsert: (m: GroupMessage) => void, onDelete: (id: string) => void) {
  const ch = sb.channel(`group:${groupId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` }, (p) => onInsert(p.new as GroupMessage))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` }, (p) => onDelete((p.old as { id: string }).id))
    .subscribe();
  return () => { void sb.removeChannel(ch); };
}

// ---------------------------------------------------------------- in-app invites
export type GroupInvite = { id: string; group_id: string; name: string; photo_url: string | null; member_count: number; inviter: string; inviter_avatar: string | null; created_at: string };
const crewChanged = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event("tally:groups-read")); };
export async function inviteToGroup(groupId: string, userIds: string[]): Promise<Ok & { invited?: number }> {
  const { data, error } = await sb.rpc("invite_to_group", { p_group_id: groupId, p_user_ids: userIds });
  if (error) return { ok: false, error: errorText(error) };
  track("group_invite_sent", { count: userIds.length });
  return data as Ok & { invited?: number };
}
export async function fetchGroupInvites(): Promise<GroupInvite[]> {
  const { data, error } = await sb.rpc("get_my_group_invites");
  if (error) return [];
  return (data ?? []) as GroupInvite[];
}
export async function respondGroupInvite(id: string, accept: boolean): Promise<Ok & { group_id?: string; name?: string }> {
  const { data, error } = await sb.rpc("respond_group_invite", { p_invite_id: id, p_accept: accept });
  crewChanged();
  if (error) return { ok: false, error: errorText(error) };
  if (accept) track("group_joined", { via: "invite" });
  return data as Ok & { group_id?: string; name?: string };
}

// ---------------------------------------------------------------- goal cheers (0159)
// One-tap cheers on goal rows in chat. No push; they only show in the chat.
export type GroupCheer = { message_id: string; user_id: string };
/** Cheers for the given (loaded) messages only, so long-running groups stay bounded and correct (0167). */
export async function fetchCheers(groupId: string, messageIds: string[]): Promise<GroupCheer[]> {
  if (!messageIds.length) return [];
  const { data, error } = await sb.from("group_message_cheers").select("message_id, user_id")
    .eq("group_id", groupId).in("message_id", messageIds).order("created_at").limit(5000);
  if (error) throw error;
  return (data ?? []) as GroupCheer[];
}
export async function cheerGroupGoal(messageId: string, userId: string): Promise<void> {
  const { error } = await sb.from("group_message_cheers").insert({ message_id: messageId, user_id: userId }); // group_id is filled in by the trigger
  if (error && error.code !== "23505") throw error; // already cheered counts as success
}
export function subscribeCheers(groupId: string, onInsert: (c: GroupCheer) => void) {
  const ch = sb.channel(`group-cheers:${groupId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_message_cheers", filter: `group_id=eq.${groupId}` }, (p) => onInsert(p.new as GroupCheer))
    .subscribe();
  return () => { void sb.removeChannel(ch); };
}

export type GroupAllTime = {
  since: string; total_oz: number; goal_days: number; member_days: number; active_days: number;
  best_day: { day: string; oz: number } | null;
};

/** All-time totals for visible members since they joined (get_group_alltime). */
export async function fetchGroupAllTime(id: string): Promise<GroupAllTime> {
  const { data, error } = await sb.rpc("get_group_alltime", { p_group_id: id });
  if (error) throw error;
  return data as GroupAllTime;
}
