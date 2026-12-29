-- Issue 0055a: the App Review demo credentials are shared in review notes, so anyone holding them
-- could change the password or email and lock out the next review. Keep both unchanged for the
-- demo fixtures. Silent (keeps old values) so GoTrue's own updates on login never fail.
-- To change a demo password on purpose: alter table auth.users disable trigger demo_credentials_lock.
create or replace function public.demo_credentials_lock()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if exists (select 1 from public.demo_fixtures f where lower(f.email) = lower(old.email)) then
    new.encrypted_password := old.encrypted_password;
    new.email := old.email;
    new.email_change := old.email_change;
    new.email_change_token_new := old.email_change_token_new;
    new.email_change_token_current := old.email_change_token_current;
  end if;
  return new;
end;
$$;
revoke all on function public.demo_credentials_lock() from public, anon, authenticated;

drop trigger if exists demo_credentials_lock on auth.users;
create trigger demo_credentials_lock before update of encrypted_password, email, email_change on auth.users
  for each row execute function public.demo_credentials_lock();
