-- The inbox returns 50 items, newest first, so a friend request or invite could be pushed out by newer
-- coach reminders before it was answered. Requests that need an answer now always make the cut.
do $$
declare def text := pg_get_functiondef('public.get_inbox()'::regprocedure);
begin
  if position('order by actionable desc, at desc limit 50' in def) > 0 then return; end if;
  if position('order by at desc limit 50' in def) = 0 then raise exception 'get_inbox changed: update this migration'; end if;
  execute replace(def, 'order by at desc limit 50', 'order by actionable desc, at desc limit 50');
end $$;
