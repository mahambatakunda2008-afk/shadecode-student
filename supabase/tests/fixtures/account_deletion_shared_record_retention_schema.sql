-- Disposable pre-migration schema. The workflow applies the real migration
-- before running the contract tests, so FK actions are exercised rather than
-- simulated by manually nulling references.
create schema if not exists auth;
do $roles$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $roles$;
create table auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $uid$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $uid$;

create table public.teacher_learner_conversations (
 id uuid primary key,
 institution_id uuid not null,
 group_id uuid not null,
 teacher_id uuid not null references auth.users(id) on delete cascade,
 learner_id uuid not null references auth.users(id) on delete cascade,
 subject text, topic text,
 status text not null default 'open' check(status in ('open','resolved','archived')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 last_message_at timestamptz not null default now(),
 check(teacher_id<>learner_id)
);
create table public.teacher_learner_messages (
 id uuid primary key,
 conversation_id uuid not null references public.teacher_learner_conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 message_kind text not null default 'message',
 body text not null,
 context_label text,
 created_at timestamptz not null default now(),
 read_at timestamptz
);

create table public.school_attendance_sessions (
 id uuid primary key,
 institution_id uuid not null,
 group_id uuid not null,
 attendance_date date not null,
 subject text not null default '',
 notes text not null default '',
 status text not null default 'draft',
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 unique(group_id,attendance_date,subject)
);
create table public.school_attendance_records (
 id uuid primary key,
 session_id uuid not null references public.school_attendance_sessions(id) on delete cascade,
 learner_id uuid not null references auth.users(id) on delete restrict,
 attendance_status text not null check(attendance_status in ('present','absent','late','excused')),
 note text not null default '',
 marked_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(session_id,learner_id)
);
