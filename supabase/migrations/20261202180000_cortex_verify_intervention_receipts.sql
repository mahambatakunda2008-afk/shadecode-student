create table if not exists public.cortex_verify_intervention_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_key text not null,
  syllabus_id text not null,
  topic_id text not null,
  curriculum_topic_key text not null,
  intervention_level text not null check (intervention_level in ('hint','method','solution')),
  teaching_strategy text not null check (teaching_strategy in ('guided-reconstruction','worked-example','retrieval-and-transfer','diagnostic-first')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  consumed_attempt_id uuid references public.lesson_quiz_attempts(id) on delete set null,
  consumed_at timestamptz,
  constraint cortex_verify_receipt_expiry_check check (expires_at > created_at),
  constraint cortex_verify_receipt_consumption_check check (
    (consumed_attempt_id is null and consumed_at is null)
    or (consumed_attempt_id is not null and consumed_at is not null)
  )
);

create index if not exists cortex_verify_receipts_user_topic_created_idx
  on public.cortex_verify_intervention_receipts(user_id, syllabus_id, curriculum_topic_key, created_at desc);

alter table public.cortex_verify_intervention_receipts enable row level security;
revoke all on public.cortex_verify_intervention_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.cortex_verify_intervention_receipts to service_role;

comment on table public.cortex_verify_intervention_receipts is
  'Server-issued, user-bound receipts for help on an exact verified curriculum topic. Receipts are not assessment evidence until consumed by a server-graded assessment transaction.';
