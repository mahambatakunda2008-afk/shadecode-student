drop index if exists public.app_notifications_dedupe_key_unique;
create unique index app_notifications_dedupe_key_unique
    on public.app_notifications (dedupe_key);
