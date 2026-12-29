-- 0151: rate-limit wrong group join codes (20 misses per user per rolling hour). Additive: a new private table,
-- and join_social_group copied from live with the check added. Response shapes are unchanged.
create table if not exists public.group_join_misses (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket timestamptz not null,
  misses int not null default 1,
  primary key (user_id, bucket)
);
alter table public.group_join_misses enable row level security;
revoke all on public.group_join_misses from anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_social_group(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  gid uuid;
  gname text;
  misses int;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- Wrong codes are rate limited per account (0151): 20 misses in a rolling hour, then no more lookups for a while.
  select coalesce(sum(a.misses), 0) into misses from group_join_misses a where a.user_id = uid and a.bucket > now() - interval '1 hour';
  if misses >= 20 then return jsonb_build_object('ok', false, 'error', 'Too many tries. Try again later.'); end if;
  select id, name into gid, gname from social_groups where join_code = upper(trim(p_code));
  if gid is null then
    insert into group_join_misses as m (user_id, bucket, misses) values (uid, date_trunc('minute', now()), 1)
      on conflict (user_id, bucket) do update set misses = m.misses + 1;
    delete from group_join_misses where user_id = uid and bucket < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'error', 'That code doesn''t match a group.');
  end if;
  if exists (select 1 from social_group_members where group_id = gid and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'You''re already in ' || gname || '.');
  end if;
  if public._group_join_refused(gid, uid) then
    return jsonb_build_object('ok', false, 'error', 'You can''t join this group.');
  end if;
  insert into social_group_members (group_id, user_id, role) values (gid, uid, 'member');
  return jsonb_build_object('ok', true, 'id', gid, 'name', gname);
end;
$function$;
