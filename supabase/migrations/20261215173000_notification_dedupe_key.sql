alter table public.app_notifications
    add column if not exists dedupe_key text;

create unique index if not exists app_notifications_dedupe_key_unique
    on public.app_notifications (dedupe_key)
    where dedupe_key is not null;

comment on column public.app_notifications.dedupe_key is
    'Optional server-side idempotency key for event-generated notifications.';
