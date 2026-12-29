-- 0076: suspended users could still join groups (join_social_group / respond_group_invite insert into
-- social_group_members, which fires notify_group_join). Reuse the moderation trigger: any membership
-- insert made by a suspended account is refused. Additive; other actors are unaffected.
drop trigger if exists block_suspended_writes on public.social_group_members;
create trigger block_suspended_writes before insert on public.social_group_members
  for each row execute function public.block_suspended_writes();
