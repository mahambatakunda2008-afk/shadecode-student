create extension if not exists dblink;

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create or replace function auth.role()
returns text language sql stable
as $$ select nullif(current_setting('request.jwt.claim.role',true),'') $$;

create table public.account_deletion_lifecycle (
  user_id uuid primary key,
  state text not null check(state='frozen'),
  frozen_at timestamptz not null default now()
);

create table public.tasks(id uuid primary key,user_id uuid not null,title text not null,completed boolean not null default false);
create table public.subjects(id uuid primary key,user_id uuid not null,name text not null);
create table public.learn_lessons(id uuid primary key,user_id uuid not null,subject_id uuid,title text not null,progress integer not null default 0);
create table public.projects(id uuid primary key,user_id uuid not null,title text not null);
create table public.project_evidence(id uuid primary key,user_id uuid not null,project_id uuid,title text not null);
create table public.project_milestones(id uuid primary key,user_id uuid not null,project_id uuid,title text not null);
create table public.focus_sessions(id uuid primary key,user_id uuid not null,duration_minutes integer not null);
create table public.cortex_events(id uuid primary key,user_id uuid not null,type text not null,data jsonb not null default '{}'::jsonb);
create table public.topic_mastery(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.canonical_learning_projection_ledger(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learner_curriculum_objective_progress(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.recommendation_cache_versions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.recommendation_cache_invalidation_events(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learner_curriculum_assessment_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.lesson_activity_events(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.lesson_notes(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.lesson_quiz_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.generated_lessons(id text primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learner_baseline_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.lesson_prerequisites(id uuid primary key,lesson_id uuid not null,prerequisite_lesson_id uuid not null);

-- Reproduce the live broad table grants discovered during the 2026-12-21 audit.
grant truncate on public.tasks, public.subjects, public.learn_lessons, public.projects,
  public.project_evidence, public.project_milestones, public.focus_sessions, public.cortex_events,
  public.topic_mastery, public.canonical_learning_projection_ledger, public.learner_curriculum_objective_progress,
  public.recommendation_cache_versions, public.recommendation_cache_invalidation_events,
  public.learner_curriculum_assessment_attempts, public.lesson_activity_events, public.lesson_notes,
  public.lesson_quiz_attempts, public.generated_lessons, public.learner_baseline_attempts, public.lesson_prerequisites
to anon, authenticated, service_role;

create or replace function public.freeze_account_for_deletion(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,928374));
  insert into public.account_deletion_lifecycle(user_id,state)
  values(p_user_id,'frozen') on conflict(user_id) do nothing;
  return true;
end $$;

-- Test-only delay trigger runs after account_deletion_write_barrier (alphabetical order),
-- holding the account advisory lock while the direct insert is in flight.
create or replace function public.test_delay_direct_write()
returns trigger language plpgsql as $$
begin
  if current_setting('test.direct_write_delay',true)='on' then perform pg_sleep(1.5); end if;
  return new;
end $$;
create trigger zz_test_delay_direct_write before insert on public.tasks
for each row execute function public.test_delay_direct_write();
