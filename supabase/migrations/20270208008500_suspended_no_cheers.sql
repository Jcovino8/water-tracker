-- 0180: suspended accounts can't send friend cheers or group goal cheers either. Additive: function body plus one trigger.
CREATE OR REPLACE FUNCTION public.block_suspended_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_suspended(auth.uid()) then return new; end if;
  -- Each branch reads only its own table's columns (plpgsql resolves NEW fields per statement).
  if tg_table_name = 'group_messages' then
    if new.kind is distinct from 'text' then return new; end if;
  elsif tg_table_name = 'coach_notifications' then
    -- Nudges and friend cheers both push the sender's name to someone else (0180).
    if new.kind not in ('nudge', 'cheer') or new.sender_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'friendships' then
    if new.status is distinct from 'pending' or new.requester_id is distinct from auth.uid() then return new; end if;
  elsif tg_table_name = 'profiles' then
    if new.display_name is not distinct from old.display_name and new.bio is not distinct from old.bio
       and new.avatar_url is not distinct from old.avatar_url and new.username is not distinct from old.username then return new; end if;
  elsif tg_table_name = 'challenge_members' then
    -- Declining or leaving stays allowed; joining or inviting does not (0082).
    if tg_op = 'UPDATE' and new.status is distinct from 'joined' then return new; end if;
  elsif tg_table_name = 'social_groups' and tg_op = 'UPDATE' then
    if new.name is not distinct from old.name and new.description is not distinct from old.description
       and new.photo_url is not distinct from old.photo_url then return new; end if;
  end if;
  raise exception 'Your account is suspended for breaking the community rules.' using errcode = '42501';
end $function$;

drop trigger if exists block_suspended_writes on public.group_message_cheers;
create trigger block_suspended_writes before insert on public.group_message_cheers
  for each row execute function public.block_suspended_writes();
