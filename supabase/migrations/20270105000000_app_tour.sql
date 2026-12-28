-- App tour: shown on a user's first session, or when they come back after 60+ days away.
alter table public.profiles
  add column if not exists last_active_at timestamptz,
  add column if not exists tour_completed_at timestamptz;

-- Existing users already know the app: seed their activity from their last sign-in
-- and mark the tour done, so only genuinely dormant accounts see it again.
update public.profiles p set
  last_active_at = coalesce(p.last_active_at, u.last_sign_in_at, p.created_at),
  tour_completed_at = coalesce(p.tour_completed_at, p.created_at)
from auth.users u where u.id = p.id;

-- Called once per app open. Records activity and says whether to show the tour.
create or replace function public.app_checkin()
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); prev timestamptz; done timestamptz; reason text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select last_active_at, tour_completed_at into prev, done from profiles where id = uid for update;
  if not found then return jsonb_build_object('show_tour', false); end if;

  if done is null then reason := 'new';
  elsif prev is not null and prev < now() - interval '60 days' then reason := 'returning';
  end if;

  -- Only roll the clock forward when we're not about to show the tour, so a tour
  -- that's closed mid-way (app killed) is offered again next time.
  if reason is null then
    update profiles set last_active_at = now() where id = uid;
  end if;

  return jsonb_build_object('show_tour', reason is not null, 'reason', coalesce(reason, ''));
end;
$$;

create or replace function public.complete_tour()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update profiles set tour_completed_at = now(), last_active_at = now() where id = auth.uid();
  return found;
end;
$$;

revoke all on function public.app_checkin() from public, anon;
revoke all on function public.complete_tour() from public, anon;
grant execute on function public.app_checkin() to authenticated;
grant execute on function public.complete_tour() to authenticated;
