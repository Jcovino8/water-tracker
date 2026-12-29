-- Issue 0003: the old policy subqueried social_group_members from its own
-- policy (42P17 infinite recursion). Same access via a non-recursive policy;
-- co-member rows remain visible through "Members can view group memberships".
drop policy if exists social_group_members_select_visible_groups on public.social_group_members;
drop policy if exists social_group_members_select_own on public.social_group_members;
create policy social_group_members_select_own on public.social_group_members
  for select to authenticated using (user_id = (select auth.uid()));
