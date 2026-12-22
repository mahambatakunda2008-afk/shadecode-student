create extension if not exists dblink;

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_admin') then create role supabase_admin nologin; end if;
end $$;

create schema if not exists auth;
create schema if not exists private;
create table auth.users(id uuid primary key);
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
create table public.native_lesson_changes(
  revision bigint generated always as identity primary key,
  user_id uuid not null,
  subject_id uuid not null,
  lesson_id uuid not null,
  deleted boolean not null default false,
  changed_at timestamptz not null default now()
);
insert into auth.users(id) values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000004');
create or replace function private.record_native_lesson_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $fixture$
begin
  if tg_op='DELETE' then
    insert into public.native_lesson_changes(user_id,subject_id,lesson_id,deleted)
    values(old.user_id,old.subject_id,old.id,true);
    return old;
  end if;
  insert into public.native_lesson_changes(user_id,subject_id,lesson_id,deleted)
  values(new.user_id,new.subject_id,new.id,false);
  return new;
end $fixture$;
create trigger learn_lessons_record_native_change
after insert or update or delete on public.learn_lessons
for each row execute function private.record_native_lesson_change();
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
create table public.learner_baseline_response_operations(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.cortex_verify_intervention_assessment_links(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.cortex_verify_intervention_receipts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.academic_contexts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.daily_focus(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.study_plans(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.cortex_memory(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_cortex(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learning_events(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learning_signals(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learner_brain_events(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_careers(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_past_paper_state(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_question_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_saved_questions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.paper_learning_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.paper_learning_sessions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.paper_learning_transfer_questions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.exam_submission_ledger(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.exam_result_questions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.native_exam_attempts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.native_exam_papers(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.cortex_generation_jobs(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.native_ai_generation_limits(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.app_notifications(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.push_device_tokens(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.notification_preferences(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.user_achievements(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.revision_queue(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.revisions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.learning_paths(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.platform_channel_identities(id uuid primary key,user_id uuid not null,channel text not null default 'whatsapp',external_user_id text not null default 'fixture-external',role text not null default 'student',status text not null default 'active',metadata jsonb not null default '{}'::jsonb,linked_at timestamptz not null default now(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(channel,external_user_id));
create table public.platform_channel_link_codes(id uuid primary key,user_id uuid not null,channel text not null default 'whatsapp',role text not null default 'student',code_digest text not null default 'fixture-digest',expires_at timestamptz not null default (now()+interval '10 minutes'),used_at timestamptz,created_at timestamptz not null default now());
create table public.user_profiles(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.lesson_library(id uuid primary key,helpful_up integer not null default 0,helpful_down integer not null default 0);
create table public.lesson_votes(id uuid primary key,user_id uuid not null,lesson_id uuid not null,helpful boolean not null);
create or replace function public.apply_lesson_vote()
returns trigger language plpgsql security definer set search_path=public
as $fixture$
begin
  if tg_op in ('UPDATE','DELETE') then
    update public.lesson_library set helpful_up=greatest(0,helpful_up-(case when old.helpful then 1 else 0 end)),
      helpful_down=greatest(0,helpful_down-(case when old.helpful then 0 else 1 end)) where id=old.lesson_id;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    update public.lesson_library set helpful_up=helpful_up+(case when new.helpful then 1 else 0 end),
      helpful_down=helpful_down+(case when new.helpful then 0 else 1 end) where id=new.lesson_id;
  end if;
  return null;
end $fixture$;
create trigger lesson_votes_apply after insert or update or delete on public.lesson_votes
for each row execute function public.apply_lesson_vote();
insert into public.lesson_library(id) values('50000000-0000-0000-0000-000000000001');
create table public.insights(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.primary_activity_progress(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.exam_logs(id uuid primary key,user_id text not null,payload jsonb not null default '{}'::jsonb);
create table public.generated_course_drafts(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb,draft jsonb not null default '{}'::jsonb,moderation_issues jsonb default '[]'::jsonb,status text not null default 'pending',result jsonb,error text,approved_at timestamptz,approved_by uuid,approved_by_label text);
create table public.sync_revisions(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);
create table public.exam_mastery_projection_ledger(id uuid primary key,user_id uuid not null,payload jsonb not null default '{}'::jsonb);

-- Reproduce both the live broad table grants and default grants for future tables.
grant truncate on all tables in schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public
  grant all on tables to anon, authenticated, service_role;

-- Minimal school-conversation schema required to compile the guarded SECURITY DEFINER reply path.
create table public.teacher_learner_conversations (
  id uuid primary key,
  institution_id uuid,
  group_id uuid,
  teacher_id uuid not null,
  learner_id uuid not null,
  subject text,
  topic text,
  status text not null default 'open',
  last_message_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.teacher_learner_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.teacher_learner_conversations(id) on delete cascade,
  sender_id uuid not null,
  message_kind text not null default 'message',
  body text not null,
  context_label text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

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

-- Nullable-owner and retention surfaces for the next lifecycle tranche.
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,xp integer not null default 0,level integer not null default 1,subjects text[] not null default '{}');
insert into public.profiles(id) select id from auth.users;
create table public.cortex_insights(id uuid primary key,user_id uuid references public.profiles(id) on delete cascade,insight text not null);
create table public.study_topics(id uuid primary key,user_id uuid references public.profiles(id) on delete cascade,subject text not null,topic text not null);
create table public.timetable(id uuid primary key,user_id uuid references public.profiles(id) on delete cascade,subject text not null,start_time text not null,end_time text not null);
create table public.daily_challenges(id uuid primary key,user_id uuid references auth.users(id) on delete cascade,title text not null);
create table public.exams(id uuid primary key,user_id uuid references public.profiles(id) on delete cascade,subject text not null);
create table public.exam_results(id uuid primary key,user_id uuid references auth.users(id),subject text,attempt_id text,score integer);
create table public.ai_usage_logs(id uuid primary key,user_id uuid references auth.users(id) on delete set null,session_id text,request_metadata jsonb,response_metadata jsonb);
create table public.export_logs(id uuid primary key,user_id uuid references auth.users(id) on delete set null,export_type text,source_id text,format text,metadata jsonb);
create table public.feedback(id uuid primary key,user_id uuid references auth.users(id),type text,message text,created_at timestamptz default now());
create table public.survey_responses(id uuid primary key,survey_id uuid,user_id uuid references auth.users(id) on delete set null,anonymous_id text,answers jsonb);
create table public.traction_events(id uuid primary key,user_id uuid references auth.users(id) on delete set null,anonymous_id text,session_id text,name text,path text,properties jsonb,client_event_id text unique);
create table public.insights_archive(id uuid primary key,user_id uuid,title text,content text,metadata jsonb);
create table public.challenge_attempts(id uuid primary key,user_id uuid references auth.users(id) on delete set null,user_name text,percentage integer,verified boolean default false);
create table public.challenges(id uuid primary key,challenger_id uuid references auth.users(id) on delete set null,challenger_name text,subject text);
create table public.ai_anomalies(id uuid primary key,user_id uuid references auth.users(id) on delete set null,resolved_by uuid references auth.users(id) on delete set null,description text,recommendation text);
create or replace function public.has_role(p_user_id uuid,p_role_name text)
returns boolean language sql stable security definer set search_path=public
as $fixture$ select p_user_id='10000000-0000-0000-0000-000000000004' and p_role_name='admin' $fixture$;
alter table public.ai_anomalies enable row level security;
create policy "Admins can manage ai_anomalies" on public.ai_anomalies for all to authenticated
using (true) with check (true);
grant all on public.ai_anomalies to authenticated,service_role;


create table public.platform_channel_message_receipts(
  id uuid primary key,
  channel text not null default 'whatsapp',
  external_message_id text not null,
  external_user_id text not null,
  phone_number_id text not null,
  user_id uuid,
  status text not null default 'processing',
  response_text text,
  delivery_status text,
  processing_started_at timestamptz not null default now(),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lease_until timestamptz not null default (now()+interval '2 minutes'),
  processed_at timestamptz,
  unique(channel,external_message_id)
);

create table public.achievements(
  id uuid primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  unlocked_at timestamp default now()
);
alter table public.achievements enable row level security;
create policy "Users can manage own achievements" on public.achievements for all to public
using (auth.uid()=user_id) with check (auth.uid()=user_id);
grant all on public.achievements to authenticated,service_role;

create table public.experiments(id uuid primary key,name text not null);
insert into public.experiments(id,name) values('57000000-0000-0000-0000-000000000001','fixture experiment');
create table public.experiment_assignments(
  id uuid primary key,
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  anonymous_id text,
  variant text not null,
  assigned_at timestamptz not null default now()
);
alter table public.experiment_assignments enable row level security;
create policy "users can create own experiment assignments" on public.experiment_assignments for insert to authenticated
with check ((user_id=auth.uid()) or (user_id is null));
create policy "users can read own experiment assignments" on public.experiment_assignments for select to authenticated
using ((user_id=auth.uid()) or has_role(auth.uid(),'admin'));
grant all on public.experiment_assignments to authenticated,service_role;

create table public.generated_course_approvals(
  id uuid primary key,
  draft_id uuid not null references public.generated_course_drafts(id) on delete cascade,
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  notes jsonb,
  approved_by_label text
);
create table public.curriculum_versions(id uuid primary key);
create table public.curriculum_objectives(id uuid primary key);
create table public.curriculum_verification_events(
  id uuid primary key,
  curriculum_version_id uuid references public.curriculum_versions(id) on delete cascade,
  objective_id uuid references public.curriculum_objectives(id) on delete cascade,
  action text not null,
  reviewer_id uuid,
  reviewer_label text,
  notes text,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.teacher_invites(
  id uuid primary key,
  code_hash text not null unique,
  note text,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);

create table public.content_reviews(
  id uuid primary key,
  question_id text not null,
  bank text not null,
  verdict text not null,
  note text,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewer_label text,
  reviewed_at timestamptz not null default now()
);
create table public.exam_question_topic_proposals(
  id uuid primary key,
  question_id uuid not null,
  proposed_topic_id text not null,
  confidence numeric,
  evidence text not null,
  source text not null,
  model text,
  status text not null,
  reviewer_id uuid references auth.users(id),
  reviewer_label text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);


-- Shared institutional relationships retain their parent institution/group,
-- but each membership and announcement-recipient row is tied to one account.
create table public.platform_institutions(id uuid primary key);
create table public.platform_groups(
  id uuid primary key,
  institution_id uuid not null references public.platform_institutions(id) on delete cascade
);
create table public.platform_institution_members(
  institution_id uuid not null references public.platform_institutions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_role text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(institution_id,user_id)
);
create table public.platform_group_members(
  group_id uuid not null references public.platform_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_role text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(group_id,user_id)
);
create table public.school_announcements(id uuid primary key);
create table public.school_announcement_recipients(
  announcement_id uuid not null references public.school_announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key(announcement_id,user_id)
);

create table public.roles(id uuid primary key,name text not null unique);
create table public.user_roles(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_at timestamptz default now(),
  assigned_by uuid references auth.users(id),
  assigned_by_label text,
  assigned_by_departed_at timestamptz,
  unique(user_id,role_id)
);
create or replace function public.is_current_user_admin()
returns boolean language sql stable security definer set search_path=public
as $fixture$
  select exists(
    select 1 from public.user_roles ur
    join public.roles r on r.id=ur.role_id
    where ur.user_id=auth.uid() and r.name='admin'
  )
$fixture$;
alter table public.user_roles enable row level security;
create policy user_roles_read_own on public.user_roles for select to authenticated
using(user_id=auth.uid());
create policy user_roles_write_admin_only on public.user_roles for all to authenticated
using(public.is_current_user_admin()) with check(public.is_current_user_admin());
grant all on public.user_roles to authenticated,service_role;
grant all on public.platform_institution_members,public.platform_group_members,
  public.school_announcement_recipients to authenticated,service_role;


-- Minimal school messaging schema used by the lifecycle-fenced RPC definitions.
-- These tables are intentionally structural fixtures: the contract below tests
-- that the migration can compile against the real RPC dependencies.
create table public.teacher_learner_conversations(
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.platform_institutions(id),
  group_id uuid not null references public.platform_groups(id),
  teacher_id uuid not null references auth.users(id),
  learner_id uuid not null references auth.users(id),
  subject text,
  topic text,
  status text not null default 'open',
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.teacher_learner_messages(
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.teacher_learner_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  message_kind text not null default 'message',
  body text not null,
  context_label text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
grant all on public.teacher_learner_conversations,public.teacher_learner_messages to authenticated,service_role;
