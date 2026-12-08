-- Durable, idempotent lesson activity events. Writes go through the authenticated server API.
create table if not exists public.lesson_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.learn_lessons(id) on delete cascade,
  client_event_id uuid not null,
  event_type text not null check (event_type in ('section_view','reading_time')),
  section_id text,
  duration_seconds integer,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint lesson_activity_duration_valid check (duration_seconds is null or duration_seconds between 1 and 300),
  constraint lesson_activity_section_valid check (section_id is null or length(section_id) <= 160),
  constraint lesson_activity_event_shape check (
    (event_type = 'section_view' and section_id is not null and duration_seconds is null)
    or (event_type = 'reading_time' and duration_seconds is not null)
  ),
  unique (user_id, client_event_id)
);
create index if not exists lesson_activity_user_lesson_time_idx
  on public.lesson_activity_events(user_id, lesson_id, occurred_at desc);
alter table public.lesson_activity_events enable row level security;
revoke all on public.lesson_activity_events from anon, authenticated;
