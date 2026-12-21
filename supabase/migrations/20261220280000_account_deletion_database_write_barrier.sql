-- Database-level account lifecycle barrier for explicitly user-owned records.
-- Requires account_deletion_lifecycle and the shared advisory-lock seed from
-- 20261220180000_atomic_exam_outbox_deletion_fence.sql.
--
-- This is intentionally a narrow first tranche. Do not add shared/institutional
-- tables until their ownership and trigger/cascade behavior are classified.


-- TRUNCATE does not fire row-level triggers and TRUNCATE ... CASCADE can
-- erase referencing tables without row-level checks. No client/service role
-- needs this capability; keep exact-row DELETE as the only cleanup mechanism.
revoke truncate on all tables in schema public from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public
  revoke truncate on tables from anon, authenticated, service_role;

create schema if not exists account_deletion_private;
revoke all on schema account_deletion_private from public, anon, authenticated;

create table if not exists account_deletion_private.cleanup_permits (
  transaction_id bigint not null,
  user_id uuid not null,
  operation text not null check (operation = 'DELETE'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (transaction_id, user_id, operation)
);
revoke all on account_deletion_private.cleanup_permits from public, anon, authenticated, service_role;

-- Called only from a trusted SECURITY DEFINER deletion transaction. The permit
-- is scoped to txid_current(), so it cannot be carried into another request.
create or replace function public.grant_account_deletion_cleanup_permit(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required for deletion cleanup';
  end if;
  if p_user_id is null then
    raise exception 'Account identity is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 928374));

  if not exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id = p_user_id and d.state = 'frozen'
  ) then
    raise exception 'Account must be frozen before cleanup';
  end if;

  delete from account_deletion_private.cleanup_permits
  where user_id = p_user_id
    and transaction_id <> txid_current();

  insert into account_deletion_private.cleanup_permits(transaction_id, user_id, operation)
  values (txid_current(), p_user_id, 'DELETE')
  on conflict (transaction_id, user_id, operation) do nothing;
end;
$fn$;

revoke all on function public.grant_account_deletion_cleanup_permit(uuid) from public, anon, authenticated;
grant execute on function public.grant_account_deletion_cleanup_permit(uuid) to service_role;

create or replace function public.enforce_account_deletion_write_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_role text := coalesce(auth.role(), '');
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_frozen boolean;
  v_permitted boolean;
begin
  if tg_op = 'INSERT' then
    v_owner := nullif(to_jsonb(NEW)->>'user_id', '')::uuid;
  elsif tg_op = 'DELETE' then
    v_owner := nullif(to_jsonb(OLD)->>'user_id', '')::uuid;
  else
    if (to_jsonb(OLD)->>'user_id') is distinct from (to_jsonb(NEW)->>'user_id') then
      raise exception 'Account ownership cannot be changed';
    end if;
    v_owner := nullif(to_jsonb(NEW)->>'user_id', '')::uuid;
  end if;

  if v_owner is null then
    raise exception 'Owned record requires an account identity';
  end if;

  if v_role = 'authenticated' then
    if v_actor is null or v_owner <> v_actor then
      raise exception 'Record ownership does not match authenticated user';
    end if;
  elsif v_role <> 'service_role' then
    raise exception 'Authenticated or service role required';
  end if;

  -- Same lock and seed as freeze_account_for_deletion and the sync RPC.
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 928374));

  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id = v_owner and d.state = 'frozen'
  ) into v_frozen;

  if not v_frozen then
    if tg_op = 'DELETE' then return OLD; else return NEW; end if;
  end if;

  if v_role = 'service_role' and tg_op = 'DELETE' then
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id = txid_current()
        and p.user_id = v_owner
        and p.operation = 'DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  end if;

  raise exception using errcode = 'P0001', message = 'Account is frozen';
end;
$fn$;

revoke all on function public.enforce_account_deletion_write_barrier() from public, anon, authenticated, service_role;

drop trigger if exists account_deletion_write_barrier on public.tasks;
create trigger account_deletion_write_barrier before insert or update or delete on public.tasks
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.subjects;
create trigger account_deletion_write_barrier before insert or update or delete on public.subjects
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learn_lessons;
create trigger account_deletion_write_barrier before insert or update or delete on public.learn_lessons
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.projects;
create trigger account_deletion_write_barrier before insert or update or delete on public.projects
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.project_evidence;
create trigger account_deletion_write_barrier before insert or update or delete on public.project_evidence
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.project_milestones;
create trigger account_deletion_write_barrier before insert or update or delete on public.project_milestones
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.focus_sessions;
create trigger account_deletion_write_barrier before insert or update or delete on public.focus_sessions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.cortex_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_events
for each row execute function public.enforce_account_deletion_write_barrier();


-- Account deletion of a lesson must not enqueue a fresh native sync-change row.
-- Preserve the existing active-account behavior while suppressing writes for a
-- frozen account; the native_lesson_changes table is guarded below as well.
create schema if not exists private;

create or replace function private.record_native_lesson_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user_id uuid;
begin
  if tg_op = 'DELETE' then
    v_user_id := old.user_id;
    if exists (
      select 1 from public.account_deletion_lifecycle d
      where d.user_id = v_user_id and d.state = 'frozen'
    ) then
      return old;
    end if;
    if not exists (select 1 from auth.users where id = v_user_id) then
      return old;
    end if;
    if auth.uid() is not null and auth.uid() is distinct from v_user_id then
      raise exception 'Lesson change ownership mismatch';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
    insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
    values(old.user_id, old.subject_id, old.id, true);
    return old;
  end if;

  if tg_op = 'UPDATE'
     and (old.user_id is distinct from new.user_id
       or old.subject_id is distinct from new.subject_id) then
    v_user_id := old.user_id;
    if exists (
      select 1 from public.account_deletion_lifecycle d
      where d.user_id = v_user_id and d.state = 'frozen'
    ) then
      return new;
    end if;
    if exists (select 1 from auth.users where id = v_user_id) then
      if auth.uid() is not null and auth.uid() is distinct from v_user_id then
        raise exception 'Lesson change ownership mismatch';
      end if;
      perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
      insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
      values(old.user_id, old.subject_id, old.id, true);
    end if;
  end if;

  v_user_id := new.user_id;
  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id = v_user_id and d.state = 'frozen'
  ) then
    return new;
  end if;
  if not exists (select 1 from auth.users where id = v_user_id) then
    return new;
  end if;
  if auth.uid() is not null and auth.uid() is distinct from v_user_id then
    raise exception 'Lesson change ownership mismatch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
  values(new.user_id, new.subject_id, new.id, false);
  return new;
end;
$fn$;

-- Derived per-user learning state and projection ledgers are written by
-- SECURITY DEFINER/service-role code and must share the same lifecycle fence.
drop trigger if exists account_deletion_write_barrier on public.topic_mastery;
create trigger account_deletion_write_barrier before insert or update or delete on public.topic_mastery
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.canonical_learning_projection_ledger;
create trigger account_deletion_write_barrier before insert or update or delete on public.canonical_learning_projection_ledger
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learner_curriculum_objective_progress;
create trigger account_deletion_write_barrier before insert or update or delete on public.learner_curriculum_objective_progress
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.recommendation_cache_versions;
create trigger account_deletion_write_barrier before insert or update or delete on public.recommendation_cache_versions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.recommendation_cache_invalidation_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.recommendation_cache_invalidation_events
for each row execute function public.enforce_account_deletion_write_barrier();

-- Additional account-owned lesson/assessment records and their projection writers.
drop trigger if exists account_deletion_write_barrier on public.learner_curriculum_assessment_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.learner_curriculum_assessment_attempts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.lesson_activity_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.lesson_activity_events
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.lesson_notes;
create trigger account_deletion_write_barrier before insert or update or delete on public.lesson_notes
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.lesson_quiz_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.lesson_quiz_attempts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.generated_lessons;
create trigger account_deletion_write_barrier before insert or update or delete on public.generated_lessons
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learner_baseline_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.learner_baseline_attempts
for each row execute function public.enforce_account_deletion_write_barrier();


-- exam_logs is service-role-only and stores its owner as text, so it uses a
-- separate strict UUID parser rather than the generic user_id UUID trigger.
create or replace function public.enforce_text_user_account_deletion_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_owner_text text;
  v_owner uuid;
  v_frozen boolean;
  v_permitted boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;

  if tg_op = 'INSERT' then
    v_owner_text := to_jsonb(NEW)->>'user_id';
  elsif tg_op = 'DELETE' then
    v_owner_text := to_jsonb(OLD)->>'user_id';
  else
    if (to_jsonb(OLD)->>'user_id') is distinct from (to_jsonb(NEW)->>'user_id') then
      raise exception 'Account ownership cannot be changed';
    end if;
    v_owner_text := to_jsonb(NEW)->>'user_id';
  end if;

  begin
    v_owner := nullif(v_owner_text, '')::uuid;
  exception when invalid_text_representation then
    raise exception 'Invalid account identity in exam_logs';
  end;
  if v_owner is null then raise exception 'exam_logs requires an account identity'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 928374));
  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_owner and d.state='frozen'
  ) into v_frozen;

  if not v_frozen then
    if tg_op='DELETE' then return OLD; else return NEW; end if;
  end if;

  if tg_op='DELETE' then
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  end if;

  raise exception using errcode='P0001',message='Account is frozen';
end;
$fn$;

revoke all on function public.enforce_text_user_account_deletion_barrier() from public, anon, authenticated, service_role;

-- More user-scoped assessment/verification receipts that are written by trusted
-- server paths and can otherwise be replayed after a lifecycle freeze.
drop trigger if exists account_deletion_write_barrier on public.learner_baseline_response_operations;
create trigger account_deletion_write_barrier before insert or update or delete on public.learner_baseline_response_operations
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.cortex_verify_intervention_assessment_links;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_verify_intervention_assessment_links
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.cortex_verify_intervention_receipts;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_verify_intervention_receipts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.native_lesson_changes;
create trigger account_deletion_write_barrier before insert or update or delete on public.native_lesson_changes
for each row execute function public.enforce_account_deletion_write_barrier();

-- Additional UUID-owned academic, Cortex and examination state from the live writer/grant audit.
drop trigger if exists account_deletion_write_barrier on public.academic_contexts;
create trigger account_deletion_write_barrier before insert or update or delete on public.academic_contexts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.daily_focus;
create trigger account_deletion_write_barrier before insert or update or delete on public.daily_focus
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.study_plans;
create trigger account_deletion_write_barrier before insert or update or delete on public.study_plans
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.cortex_memory;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_memory
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_cortex;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_cortex
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learning_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.learning_events
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learning_signals;
create trigger account_deletion_write_barrier before insert or update or delete on public.learning_signals
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learner_brain_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.learner_brain_events
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_careers;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_careers
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_past_paper_state;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_past_paper_state
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_question_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_question_attempts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_saved_questions;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_saved_questions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.paper_learning_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.paper_learning_attempts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.paper_learning_sessions;
create trigger account_deletion_write_barrier before insert or update or delete on public.paper_learning_sessions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.paper_learning_transfer_questions;
create trigger account_deletion_write_barrier before insert or update or delete on public.paper_learning_transfer_questions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exam_submission_ledger;
create trigger account_deletion_write_barrier before insert or update or delete on public.exam_submission_ledger
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exam_result_questions;
create trigger account_deletion_write_barrier before insert or update or delete on public.exam_result_questions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.native_exam_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.native_exam_attempts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.native_exam_papers;
create trigger account_deletion_write_barrier before insert or update or delete on public.native_exam_papers
for each row execute function public.enforce_account_deletion_write_barrier();


-- User-owned notification, profile, revision and platform-link state from the next live grant tranche.
drop trigger if exists account_deletion_write_barrier on public.cortex_generation_jobs;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_generation_jobs
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.native_ai_generation_limits;
create trigger account_deletion_write_barrier before insert or update or delete on public.native_ai_generation_limits
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.app_notifications;
create trigger account_deletion_write_barrier before insert or update or delete on public.app_notifications
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.push_device_tokens;
create trigger account_deletion_write_barrier before insert or update or delete on public.push_device_tokens
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.notification_preferences;
create trigger account_deletion_write_barrier before insert or update or delete on public.notification_preferences
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_achievements;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_achievements
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.revision_queue;
create trigger account_deletion_write_barrier before insert or update or delete on public.revision_queue
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.revisions;
create trigger account_deletion_write_barrier before insert or update or delete on public.revisions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.learning_paths;
create trigger account_deletion_write_barrier before insert or update or delete on public.learning_paths
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.platform_channel_identities;
create trigger account_deletion_write_barrier before insert or update or delete on public.platform_channel_identities
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.platform_channel_link_codes;
create trigger account_deletion_write_barrier before insert or update or delete on public.platform_channel_link_codes
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.user_profiles;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_profiles
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.insights;
create trigger account_deletion_write_barrier before insert or update or delete on public.insights
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.primary_activity_progress;
create trigger account_deletion_write_barrier before insert or update or delete on public.primary_activity_progress
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.lesson_votes;
create trigger account_deletion_write_barrier before insert or update or delete on public.lesson_votes
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exam_logs;
create trigger account_deletion_write_barrier before insert or update or delete on public.exam_logs
for each row execute function public.enforce_text_user_account_deletion_barrier();

drop trigger if exists account_deletion_write_barrier on public.generated_course_drafts;
create trigger account_deletion_write_barrier before insert or update or delete on public.generated_course_drafts
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.sync_revisions;
create trigger account_deletion_write_barrier before insert or update or delete on public.sync_revisions
for each row execute function public.enforce_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exam_mastery_projection_ledger;
create trigger account_deletion_write_barrier before insert or update or delete on public.exam_mastery_projection_ledger
for each row execute function public.enforce_account_deletion_write_barrier();

