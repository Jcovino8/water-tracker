-- Recovered from production (supabase_migrations.schema_migrations version 20261229003157) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create or replace function public.get_my_groups() returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select coalesce(jsonb_agg(x order by x->>'last_at' desc nulls last), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description, 'photo_url', g.photo_url, 'join_code', g.join_code,
      'is_owner', g.owner_id = auth.uid(),
      'member_count', (select count(*) from social_group_members x where x.group_id = g.id),
      'unread', (select count(*) from group_messages gm where gm.group_id = g.id and gm.created_at > m.last_read_at
                   and gm.user_id is distinct from auth.uid()
                   and not exists (select 1 from user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = gm.user_id)),
      'last_message', (select jsonb_build_object('body', gm.body, 'kind', gm.kind, 'name', p.display_name, 'is_me', gm.user_id = auth.uid())
                       from group_messages gm left join profiles p on p.id = gm.user_id
                       where gm.group_id = g.id
                         and not exists (select 1 from user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = gm.user_id)
                       order by gm.created_at desc limit 1),
      'last_at', coalesce((select max(gm.created_at) from group_messages gm where gm.group_id = g.id), g.created_at)
    ) as x
    from social_groups g join social_group_members m on m.group_id = g.id and m.user_id = auth.uid()
  ) s;
$function$;
