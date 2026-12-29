-- Issue 0001: group photos must come from this project's avatars bucket.
-- Owners can UPDATE social_groups directly (RLS owner policy), which bypassed
-- the RPC's photo check; the RPC regex also accepted any *.supabase.co project.

alter table public.social_groups
  add constraint social_groups_photo_url_host
  check (photo_url is null or photo_url like 'https://wlxxncpqcejeeapxpxvf.supabase.co/storage/v1/object/public/avatars/%');

create or replace function public.update_social_group(p_group_id uuid, p_name text default null, p_description text default null, p_photo_url text default null, p_clear_photo boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_groups where id = p_group_id and owner_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'Only the group owner can edit it.');
  end if;
  if p_name is not null and length(btrim(p_name)) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'error', 'Name must be 1–40 characters.');
  end if;
  if p_photo_url is not null and p_photo_url not like 'https://wlxxncpqcejeeapxpxvf.supabase.co/storage/v1/object/public/avatars/%' then
    return jsonb_build_object('ok', false, 'error', 'Invalid photo.');
  end if;
  update social_groups set
    name = coalesce(nullif(btrim(p_name), ''), name),
    description = case when p_description is null then description else nullif(left(btrim(p_description), 160), '') end,
    photo_url = case when p_clear_photo then null else coalesce(p_photo_url, photo_url) end,
    updated_at = now()
  where id = p_group_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.update_social_group(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.update_social_group(uuid, text, text, text, boolean) to authenticated;
