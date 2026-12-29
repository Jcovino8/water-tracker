-- 0081 follow-ups (bug_hunter 07:06-09:30). No behavior change.
-- 1. initplan: evaluate auth.uid() once per statement on the newer streak_freezes policy.
alter policy "streak_freezes select own" on public.streak_freezes using (user_id = (select auth.uid()));
-- 2. Unindexed FK: account deletion cascades from profiles to group_message_cheers by user_id.
create index if not exists group_message_cheers_user_id_idx on public.group_message_cheers (user_id);
-- 3. Plain btree indexes that duplicate the leading column of a unique index (they back no constraint).
drop index if exists public.profiles_username_idx;                     -- profiles_username_key (username)
drop index if exists public.idx_social_group_members_group_id;         -- social_group_members_unique (group_id, user_id)
drop index if exists public.friendships_requester_id_idx;              -- friendships_unique_pair (requester_id, addressee_id)
drop index if exists public.water_entry_additions_water_entry_id_idx;  -- water_entry_additions_one_per_type (water_entry_id, addition_type)
