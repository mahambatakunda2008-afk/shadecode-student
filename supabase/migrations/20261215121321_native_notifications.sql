-- Native notification centre and per-learner preferences.
-- Inserts are service-role only; authenticated learners can read their own
-- notifications and mark them read, while preferences are self-managed.

create table if not exists public.app_notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    type text not null check (type in (
        'study_reminder', 'streak', 'achievement', 'cortex_insight',
        'lesson_ready', 'exam_ready', 'exam_result', 'deadline',
        'announcement', 'system'
    )),
    priority text not null default 'normal'
        check (priority in ('low', 'normal', 'high', 'urgent')),
    title text not null check (char_length(title) between 1 and 120),
    body text not null default '' check (char_length(body) <= 1200),
    href text,
    created_at timestamptz not null default now(),
    read_at timestamptz,
    expires_at timestamptz,
    metadata jsonb not null default '{}'::jsonb
        check (jsonb_typeof(metadata) = 'object'),
    constraint app_notifications_safe_href check (
        href is null or (
            left(href, 1) = '/'
            and left(href, 2) <> '//'
            and position(':' in href) = 0
            and href !~ '(^|/)\.\.(/|$)'
        )
    )
);

create index if not exists app_notifications_user_created_idx
    on public.app_notifications (user_id, created_at desc);
create index if not exists app_notifications_user_unread_idx
    on public.app_notifications (user_id, created_at desc)
    where read_at is null;

alter table public.app_notifications enable row level security;

drop policy if exists "Learners read their own notifications" on public.app_notifications;
create policy "Learners read their own notifications"
    on public.app_notifications for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Learners mark their own notifications read" on public.app_notifications;
create policy "Learners mark their own notifications read"
    on public.app_notifications for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

revoke all on table public.app_notifications from anon, authenticated;
grant select on table public.app_notifications to authenticated;
grant update (read_at) on table public.app_notifications to authenticated;
grant all on table public.app_notifications to service_role;

create table if not exists public.notification_preferences (
    user_id uuid primary key references auth.users(id) on delete cascade,
    enabled boolean not null default true,
    study_reminders boolean not null default true,
    streaks boolean not null default true,
    achievements boolean not null default true,
    cortex_insights boolean not null default true,
    lesson_ready boolean not null default true,
    exam_ready boolean not null default true,
    exam_results boolean not null default true,
    deadlines boolean not null default true,
    announcements boolean not null default true,
    system boolean not null default true,
    updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

drop policy if exists "Learners read their own notification preferences" on public.notification_preferences;
create policy "Learners read their own notification preferences"
    on public.notification_preferences for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Learners create their own notification preferences" on public.notification_preferences;
create policy "Learners create their own notification preferences"
    on public.notification_preferences for insert to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "Learners update their own notification preferences" on public.notification_preferences;
create policy "Learners update their own notification preferences"
    on public.notification_preferences for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

revoke all on table public.notification_preferences from anon, authenticated;
grant select, insert, update on table public.notification_preferences to authenticated;
grant all on table public.notification_preferences to service_role;
