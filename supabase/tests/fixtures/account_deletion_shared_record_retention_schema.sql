-- Disposable target-contract fixture for account-deletion retention.
-- This is deliberately NOT a production migration. It models the minimum
-- anonymised-history shape that a future, reviewed migration must satisfy.
create schema if not exists auth;
create table auth.users (
  id uuid primary key
);

create table public.teacher_learner_conversations (
  id uuid primary key,
  teacher_id uuid references auth.users(id) on delete set null,
  learner_id uuid references auth.users(id) on delete set null,
  teacher_label text not null default 'Teacher',
  learner_label text not null default 'Learner',
  status text not null default 'archived'
);

create table public.teacher_learner_messages (
  id uuid primary key,
  conversation_id uuid not null references public.teacher_learner_conversations(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  sender_label text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.school_attendance_sessions (
  id uuid primary key,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_by_label text not null default 'School staff',
  updated_by_label text not null default 'School staff',
  attendance_date date not null
);

create table public.school_attendance_records (
  id uuid primary key,
  session_id uuid not null references public.school_attendance_sessions(id) on delete cascade,
  learner_id uuid references auth.users(id) on delete set null,
  marked_by uuid references auth.users(id) on delete set null,
  learner_label text not null default 'Learner',
  marked_by_label text not null default 'School staff',
  attendance_status text not null check (attendance_status in ('present','absent','late','excused')),
  note text not null default ''
);
