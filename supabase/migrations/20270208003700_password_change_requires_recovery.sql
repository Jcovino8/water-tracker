-- 0098: GoTrue accepted PUT /auth/v1/user {password} from any access token, so a stolen token became a
-- permanent takeover. The app only changes passwords from a reset link (app/reset-password), so on the
-- server a password change must follow a recovery email or a reauthentication nonce sent within the last hour.
-- Inserts (signup) are untouched. To set a password by hand, send a recovery email first, or disable this trigger.
-- Fires after demo_credentials_lock (alphabetical), which already pins demo passwords.
create or replace function public.password_change_requires_recovery()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and not (coalesce(old.recovery_sent_at, '-infinity') > now() - interval '1 hour'
              or coalesce(old.reauthentication_sent_at, '-infinity') > now() - interval '1 hour') then
    raise exception 'Password changes need a fresh reset link.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.password_change_requires_recovery() from public, anon, authenticated;

drop trigger if exists password_change_requires_recovery on auth.users;
create trigger password_change_requires_recovery before update of encrypted_password on auth.users
  for each row execute function public.password_change_requires_recovery();
