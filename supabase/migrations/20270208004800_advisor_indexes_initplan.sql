-- 0081: Supabase advisor findings.
-- Index foreign keys that RLS/RPC/rate-limit checks filter by, drop the duplicate friendships indexes
-- (identical to friendships_requester_id_idx / friendships_addressee_id_idx and not used by any constraint),
-- and wrap auth.uid() in (select ...) so policies evaluate it once per query instead of per row.
-- Policy expressions were copied from live pg_policies; only auth.uid() is wrapped.
-- The duplicate group_messages rate-limit trigger (limit_group_message_rate) is already gone on prod.

create index if not exists user_blocks_blocked_id_idx on public.user_blocks (blocked_id, blocker_id);
create index if not exists group_messages_user_created_idx on public.group_messages (user_id, created_at desc);
create index if not exists coach_notifications_sender_idx on public.coach_notifications (sender_id, kind, sent_at desc) where sender_id is not null;
create index if not exists group_invites_inviter_created_idx on public.group_invites (inviter_id, created_at desc);
create index if not exists reports_reporter_idx on public.reports (reporter_id);
create index if not exists reports_target_user_idx on public.reports (target_user_id);
create index if not exists social_group_bans_user_idx on public.social_group_bans (user_id);
create index if not exists challenges_creator_idx on public.challenges (creator_id);
drop trigger if exists limit_group_message_rate on public.group_messages;

drop index if exists public.idx_friendships_requester_id;
drop index if exists public.idx_friendships_addressee_id;

alter policy friendships_select_own on public.friendships using ((((select auth.uid()) IS NOT NULL) AND (((select auth.uid()) = requester_id) OR ((select auth.uid()) = addressee_id))));
alter policy "Users can insert their own profile" on public.profiles with check (((select auth.uid()) = id));
alter policy "Users can update their own profile" on public.profiles using (((select auth.uid()) = id));
alter policy "Users can view their own profile" on public.profiles using (((select auth.uid()) = id));
alter policy reports_insert_own on public.reports with check ((reporter_id = (select auth.uid())));
alter policy reports_select_own on public.reports using ((reporter_id = (select auth.uid())));
alter policy "Members can view group memberships" on public.social_group_members using (is_social_group_member(group_id, (select auth.uid())));
alter policy "Members can view their groups" on public.social_groups using (is_social_group_member(id, (select auth.uid())));
alter policy "Owners can delete their groups" on public.social_groups using (((select auth.uid()) = owner_id));
alter policy "Owners can update their groups" on public.social_groups using (((select auth.uid()) = owner_id)) with check (((select auth.uid()) = owner_id));
alter policy social_groups_select_members on public.social_groups using ((((select auth.uid()) IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM social_group_members gm
  WHERE ((gm.group_id = social_groups.id) AND (gm.user_id = (select auth.uid())))))));
alter policy social_groups_update_owner on public.social_groups using ((((select auth.uid()) IS NOT NULL) AND ((select auth.uid()) = owner_id))) with check ((((select auth.uid()) IS NOT NULL) AND ((select auth.uid()) = owner_id)));
alter policy user_blocks_own on public.user_blocks using ((blocker_id = (select auth.uid()))) with check ((blocker_id = (select auth.uid())));
