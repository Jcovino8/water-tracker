-- Rebrand: user-facing "Tally" -> "Fathom" in database functions.
do $$
declare f record; def text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prosrc ~ '\mTally\M'
  loop
    def := regexp_replace(pg_get_functiondef(f.oid), '\mTally\M', 'Fathom', 'g');
    execute def;
  end loop;
end $$;
