-- 0071: water_entries.user_id was nullable. One orphan row (2570279c-..., 25 oz nfc, 2026-08-14, user_id null)
-- belonged to nobody and could never be removed by account deletion. Every live insert path sets user_id
-- (RLS insert policy, log_nfc_tap, coach_edit_log, demo_topup, demo_restore), so NOT NULL is backward compatible.
-- group_messages.user_id stays nullable on purpose (notify_group_message tolerates null authors).
delete from public.water_entries where user_id is null;
alter table public.water_entries alter column user_id set not null;
