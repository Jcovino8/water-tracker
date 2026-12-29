-- 0011: owners could PATCH social_groups directly and skip update_social_group's checks (e.g. join_code 'aa' made a group unjoinable).
-- No client on main or overnight writes the table directly; create/update go through the definer RPCs.
revoke update, insert on public.social_groups from anon, authenticated;

alter table public.social_groups drop constraint if exists social_groups_join_code_format;
alter table public.social_groups add constraint social_groups_join_code_format check (join_code ~ '^[A-Z0-9]{8}$') not valid;
alter table public.social_groups validate constraint social_groups_join_code_format;

alter table public.social_groups drop constraint if exists social_groups_name_len_40;
alter table public.social_groups add constraint social_groups_name_len_40 check (char_length(btrim(name)) between 1 and 40) not valid;
alter table public.social_groups validate constraint social_groups_name_len_40;
