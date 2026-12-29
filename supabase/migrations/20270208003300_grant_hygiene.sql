-- 0013 (remaining safe subset): grant hygiene.
-- 1. Trigger functions are never called directly; EXECUTE isn't checked when a trigger fires, so client roles don't need it.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 2. Signed-in-only RPCs: no anon execute (they all need auth.uid()).
revoke execute on function public.am_i_moderator() from public, anon;
revoke execute on function public.block_user(uuid) from public, anon;
revoke execute on function public.unblock_user(uuid) from public, anon;
grant execute on function public.am_i_moderator() to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;

-- 3. Duplicate rate limit: group_message_rate_limit (same 20/min rule, plus btrim/created_at) stays.
drop trigger if exists limit_group_message_rate on public.group_messages;

-- 4. An addition can't be re-pointed at someone else's entry (mirrors the insert policy).
drop policy if exists water_entry_additions_update_own on public.water_entry_additions;
create policy water_entry_additions_update_own on public.water_entry_additions for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.water_entries e
     where e.id = water_entry_additions.water_entry_id and e.user_id = (select auth.uid())));
