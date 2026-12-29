-- Issue 0014 (App Store 5.1.2(i)): explicit permission before sending data to the third-party AI coach.
alter table public.coach_settings add column if not exists ai_consent_at timestamptz;

create or replace function public.set_coach_ai_consent(p_on boolean)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v timestamptz := case when p_on then now() end;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into coach_settings (user_id, ai_consent_at) values (uid, v)
  on conflict (user_id) do update set ai_consent_at = v, updated_at = now();
  return v;
end;
$$;
revoke all on function public.set_coach_ai_consent(boolean) from public, anon;
grant execute on function public.set_coach_ai_consent(boolean) to authenticated;
