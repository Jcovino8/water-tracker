-- Issue 0030: native iOS registers "apns:<device token>" with placeholder keys,
-- which the web-push-only checks rejected. Allow that shape; web rules unchanged.
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_check;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_p256dh_check;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_auth_check;

alter table public.push_subscriptions add constraint push_subscriptions_endpoint_check
  check ((endpoint like 'https://%' and length(endpoint) < 1000) or endpoint ~ '^apns:[0-9A-Fa-f]{32,200}$');
alter table public.push_subscriptions add constraint push_subscriptions_p256dh_check
  check (case when endpoint like 'apns:%' then length(p256dh) between 1 and 200 else length(p256dh) between 40 and 200 end);
alter table public.push_subscriptions add constraint push_subscriptions_auth_check
  check (case when endpoint like 'apns:%' then length(auth) between 1 and 100 else length(auth) between 10 and 100 end);
