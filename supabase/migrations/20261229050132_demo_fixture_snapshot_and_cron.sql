-- Recovered from production (supabase_migrations.schema_migrations version 20261229050132) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
select public.demo_snapshot(e) from unnest(array['appreview@fathom.app','sam.demo@fathom.app','priya.demo@fathom.app','marcus.demo@fathom.app']) e where exists (select 1 from auth.users where email = e);
select cron.schedule('demo-restore', '40 * * * *', 'select public.demo_restore()');
