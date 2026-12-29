-- 0089: the avatars bucket allowed unlimited uploads, from suspended users too, under any file name.
-- Adds a per-user cap of 12 objects, blocks suspended users, and requires the app's two name shapes
-- (same on main): <uid>/<ms>.jpg and <uid>/group-<group uuid>-<ms>.jpg. The app removes stale files after each upload.
create or replace function public.avatar_upload_allowed(p_name text)
returns boolean language plpgsql stable security definer set search_path = public, storage as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  if p_name !~ ('^' || uid::text || '/(group-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-)?[0-9]{10,16}\.jpg$') then return false; end if;
  if public.is_suspended(uid) then return false; end if;
  return (select count(*) from storage.objects o
           where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = uid::text) < 12;
end $$;
revoke all on function public.avatar_upload_allowed(text) from public, anon;
grant execute on function public.avatar_upload_allowed(text) to authenticated;

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.avatar_upload_allowed(name));
-- avatars_update_own unchanged (the app never upserts).
