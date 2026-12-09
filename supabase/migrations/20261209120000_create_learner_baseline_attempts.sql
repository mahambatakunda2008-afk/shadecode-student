-- Durable, resumable baseline diagnostic attempts.
-- Item snapshots (including answer keys) are written by trusted server code only.
-- Learners may checkpoint one response at a time through the owner-checked RPC.

create table if not exists public.learner_baseline_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  curriculum_version_id uuid references public.curriculum_versions(id) on delete set null,
  syllabus_id text,
  assessment_version text not null,
  item_set jsonb not null check (case when jsonb_typeof(item_set) = 'array' then jsonb_array_length(item_set) between 1 and 40 else false end),
  responses jsonb not null default '{}'::jsonb check (jsonb_typeof(responses) = 'object'),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'abandoned')),
  revision integer not null default 0 check (revision >= 0),
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, user_id)
);

create index if not exists learner_baseline_attempts_owner_recent_idx
  on public.learner_baseline_attempts(user_id, created_at desc);
create index if not exists learner_baseline_attempts_owner_subject_open_idx
  on public.learner_baseline_attempts(user_id, subject_id, updated_at desc)
  where status = 'in_progress';

alter table public.learner_baseline_attempts enable row level security;
revoke all on public.learner_baseline_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.learner_baseline_attempts to service_role;

