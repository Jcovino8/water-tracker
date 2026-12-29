-- 0114: push endpoints could be any https URL, so coach-push sent VAPID-signed POSTs to arbitrary hosts.
-- Only the push services browsers actually hand out (plus native APNs tokens) are accepted now. Existing rows all pass.
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_host_check;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_host_check check (
  endpoint ~ '^apns:'
  or endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
);
