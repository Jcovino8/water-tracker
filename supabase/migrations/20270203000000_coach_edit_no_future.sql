-- Coach edits: refuse drinks timed in the future (planned drinks aren't consumed yet) instead of clamping to now.
do $$
declare def text := pg_get_functiondef('public.coach_edit_log(text, text, numeric, text, uuid, text)'::regprocedure);
begin
  if position('hasn''''t happened yet' in def) > 0 then return; end if;
  def := replace(def, 'if ts > now() then ts := now(); end if;',
    'if ts > now() + interval ''10 minutes'' then return jsonb_build_object(''ok'', false, ''error'', ''That time hasn''''t happened yet, so I only logged drinks you already had.''); end if;
    if ts > now() then ts := now(); end if;');
  execute def;
end $$;
