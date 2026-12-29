-- 0186: upsert/move go through the UPDATE policy, which skipped 0089's suspension and name checks.
create or replace function public.avatar_overwrite_allowed(p_name text)
returns boolean language plpgsql stable security definer set search_path = public, storage as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  if p_name !~ ('^' || uid::text || '/(group-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-)?[0-9]{10,16}\.jpg$') then return false; end if;
  return not public.is_suspended(uid);
end $$;
revoke all on function public.avatar_overwrite_allowed(text) from public, anon;
grant execute on function public.avatar_overwrite_allowed(text) to authenticated;

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.avatar_overwrite_allowed(name));
