-- Explicit, purpose-specific consent for outbound communication channels.
create table if not exists public.platform_channel_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'sms', 'email')),
  purpose text not null check (purpose in ('study_session_reminder', 'exam_approaching', 'important_learning_alert')),
  status text not null default 'withdrawn' check (status in ('granted', 'withdrawn')),
  source text not null,
  granted_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, channel, purpose),
  check (
    (status = 'granted' and granted_at is not null and withdrawn_at is null)
    or (status = 'withdrawn' and withdrawn_at is not null)
  )
);

create index if not exists platform_channel_consents_user_channel_idx
  on public.platform_channel_consents (user_id, channel, status);

alter table public.platform_channel_consents enable row level security;
revoke all on public.platform_channel_consents from anon, authenticated;
