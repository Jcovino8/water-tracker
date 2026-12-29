-- 0115: five tables no app, edge or database code references still had client write grants.
-- nfc_pairing_sessions also had own-row write policies, so any signed-in user could insert unlimited rows.
-- Reads are left as they were; dropping the tables is Jack's call.
revoke insert, update, delete, truncate on public.nfc_pairing_sessions, public.clubs, public.club_members,
  public.tracker_settings_legacy, public.user_accomplishments from anon, authenticated;
drop policy if exists nfc_pairing_sessions_insert_own on public.nfc_pairing_sessions;
drop policy if exists nfc_pairing_sessions_update_own on public.nfc_pairing_sessions;
drop policy if exists nfc_pairing_sessions_delete_own on public.nfc_pairing_sessions;
