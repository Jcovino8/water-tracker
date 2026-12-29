-- 0083: TRUNCATE ignores RLS. No client path needs it, so take it away from the API roles (defense in depth).
do $$ declare t record; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('revoke truncate on table public.%I from anon, authenticated', t.relname);
  end loop;
end $$;
alter default privileges in schema public revoke truncate on tables from anon, authenticated;
