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

create table if not exists account_deletion_private.retention_permits (
  transaction_id bigint not null,
  user_id uuid not null,
  table_name text not null check (table_name in ('challenge_attempts','ai_anomalies','generated_course_approvals','curriculum_verification_events','content_reviews','exam_question_topic_proposals','generated_course_drafts','user_roles')),
  operation text not null check (operation = 'UPDATE'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (transaction_id, user_id, table_name, operation)
);
revoke all on account_deletion_private.retention_permits from public, anon, authenticated, service_role;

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

  -- The transaction-bound private permit is issued only by trusted cleanup
  -- code. It must also work when Auth performs the parent DELETE under its
  -- own database role rather than a service-role request JWT.
  if tg_op='DELETE' then
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current()
        and p.user_id=v_owner
        and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  end if;

  -- The approver-neutralization update on a shared draft changes only the
  -- approver fields. Its private permit belongs to the departing approver,
  -- while the draft itself remains owned by another active account.
  if tg_op='UPDATE' and tg_table_name='generated_course_drafts'
     and nullif(to_jsonb(OLD)->>'approved_by','') is not null
     and nullif(to_jsonb(NEW)->>'approved_by','') is null then
    select exists (
      select 1 from account_deletion_private.retention_permits p
      where p.transaction_id=txid_current()
        and p.user_id=nullif(to_jsonb(OLD)->>'approved_by','')::uuid
        and p.table_name='generated_course_drafts'
        and p.operation='UPDATE'
    ) into v_permitted;
    if v_permitted then
      if (to_jsonb(NEW)-'approved_by'-'approved_by_label')
         is distinct from
         (to_jsonb(OLD)-'approved_by'-'approved_by_label')
         or coalesce(to_jsonb(NEW)->>'approved_by_label','')<>'Former reviewer' then
        raise exception 'Only approver attribution may be neutralized';
      end if;
      -- This is an attribution-only system update to another user's shared
      -- draft, not a learner write. The row lock serializes it with draft
      -- deletion; the permit is bound to the departing approver.
      return NEW;
    end if;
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



-- Nullable-owner tables can hold either an account-attributed row or a
-- genuinely anonymous row. A signed-in session cannot erase its owner id.
create or replace function public.enforce_nullable_account_deletion_write_barrier()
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
  v_admin boolean := false;
begin
  if v_role='authenticated' and tg_table_name='ai_anomalies' and v_actor is not null then
    v_admin := public.has_role(v_actor,'admin');
  end if;

  if tg_op = 'INSERT' then
    v_owner := nullif(to_jsonb(NEW)->>'user_id', '')::uuid;
  elsif tg_op = 'DELETE' then
    v_owner := nullif(to_jsonb(OLD)->>'user_id', '')::uuid;
  else
    if (to_jsonb(OLD)->>'user_id') is distinct from (to_jsonb(NEW)->>'user_id') then
      select exists (
        select 1 from account_deletion_private.retention_permits p
        where p.transaction_id=txid_current()
          and p.user_id=nullif(to_jsonb(OLD)->>'user_id','')::uuid
          and p.table_name=tg_table_name
          and p.operation='UPDATE'
      ) into v_permitted;
      if tg_table_name in ('challenge_attempts','ai_anomalies') and v_permitted then
        return NEW;
      end if;
      raise exception 'Account ownership cannot be changed';
    end if;
    v_owner := nullif(to_jsonb(NEW)->>'user_id', '')::uuid;
  end if;

  if v_owner is null then
    if v_role in ('anon','service_role') then
      if tg_op='DELETE' then return OLD; else return NEW; end if;
    end if;
    if v_role='authenticated' and v_admin then
      if tg_op='DELETE' then return OLD; else return NEW; end if;
    end if;
    if v_role='authenticated' then
      raise exception 'Anonymous record cannot be written by an authenticated user';
    end if;
    raise exception 'Anonymous or service role required for ownerless records';
  end if;

  if tg_op='DELETE' then
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  end if;

  if v_role='authenticated' then
    if v_actor is null or (v_owner<>v_actor and not v_admin) then
      raise exception 'Record ownership does not match authenticated user';
    end if;
  elsif v_role<>'service_role' then
    raise exception 'Authenticated or service role required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 928374));
  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_owner and d.state='frozen'
  ) into v_frozen;

  if not v_frozen then
    if tg_op='DELETE' then return OLD; else return NEW; end if;
  end if;

  raise exception using errcode='P0001',message='Account is frozen';
end;
$fn$;
revoke all on function public.enforce_nullable_account_deletion_write_barrier() from public,anon,authenticated,service_role;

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
  -- A private permit created by the trusted Auth BEFORE DELETE trigger is
  -- sufficient for this exact row deletion, regardless of the caller role.
  if tg_op='DELETE' then
    v_owner_text := to_jsonb(OLD)->>'user_id';
    begin
      v_owner := nullif(v_owner_text, '')::uuid;
    exception when invalid_text_representation then
      raise exception 'Invalid account identity in exam_logs';
    end;
    if v_owner is not null and exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
    ) then
      return OLD;
    end if;
  end if;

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


drop trigger if exists account_deletion_write_barrier on public.cortex_insights;
create trigger account_deletion_write_barrier before insert or update or delete on public.cortex_insights
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.study_topics;
create trigger account_deletion_write_barrier before insert or update or delete on public.study_topics
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.timetable;
create trigger account_deletion_write_barrier before insert or update or delete on public.timetable
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.daily_challenges;
create trigger account_deletion_write_barrier before insert or update or delete on public.daily_challenges
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exams;
create trigger account_deletion_write_barrier before insert or update or delete on public.exams
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.exam_results;
create trigger account_deletion_write_barrier before insert or update or delete on public.exam_results
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.ai_usage_logs;
create trigger account_deletion_write_barrier before insert or update or delete on public.ai_usage_logs
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.export_logs;
create trigger account_deletion_write_barrier before insert or update or delete on public.export_logs
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.feedback;
create trigger account_deletion_write_barrier before insert or update or delete on public.feedback
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.survey_responses;
create trigger account_deletion_write_barrier before insert or update or delete on public.survey_responses
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.traction_events;
create trigger account_deletion_write_barrier before insert or update or delete on public.traction_events
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.insights_archive;
create trigger account_deletion_write_barrier before insert or update or delete on public.insights_archive
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.challenge_attempts;
create trigger account_deletion_write_barrier before insert or update or delete on public.challenge_attempts
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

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






-- Experiment assignments are account-attributed when a user is signed in.
-- Remove the authenticated NULL-owner allowance; anonymous assignments belong
-- to the service-side ingestion path and remain possible there.
drop policy if exists "users can create own experiment assignments" on public.experiment_assignments;
create policy "users can create own experiment assignments"
  on public.experiment_assignments for insert to authenticated
  with check (user_id=auth.uid());

-- The previous live policy was named admin-only but had USING/WITH CHECK=true.
-- Repair it before exposing this nullable-owner table to authenticated clients.
alter table public.ai_anomalies enable row level security;
drop policy if exists "Admins can manage ai_anomalies" on public.ai_anomalies;
create policy "Admins can manage ai_anomalies"
  on public.ai_anomalies for all to authenticated
  using (public.has_role(auth.uid(),'admin'))
  with check (public.has_role(auth.uid(),'admin'));

drop trigger if exists account_deletion_write_barrier on public.achievements;
create trigger account_deletion_write_barrier before insert or update or delete on public.achievements
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.experiment_assignments;
create trigger account_deletion_write_barrier before insert or update or delete on public.experiment_assignments
for each row execute function public.enforce_nullable_account_deletion_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.ai_anomalies;
create trigger account_deletion_write_barrier before insert or update or delete on public.ai_anomalies
for each row execute function public.enforce_nullable_account_deletion_write_barrier();


-- Shared curriculum/approval audit rows retain their event, but reviewer
-- attribution is neutralized when the reviewer account is deleted.
alter table public.curriculum_verification_events add column if not exists reviewer_label text;
alter table public.generated_course_approvals alter column approved_by drop not null;
alter table public.generated_course_approvals add column if not exists approved_by_label text;
alter table public.generated_course_drafts add column if not exists approved_by_label text;
alter table public.content_reviews alter column reviewer_id drop not null;
alter table public.content_reviews add column if not exists reviewer_label text;
alter table public.exam_question_topic_proposals add column if not exists reviewer_label text;

create or replace function public.enforce_reviewer_identity_lifecycle_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_column text := tg_argv[0];
  v_role text := coalesce(auth.role(),'');
  v_old_owner uuid;
  v_owner uuid;
  v_frozen boolean;
  v_permitted boolean;
begin
  if tg_op='INSERT' then
    v_owner := nullif(to_jsonb(NEW)->>v_column,'')::uuid;
  else
    v_old_owner := nullif(to_jsonb(OLD)->>v_column,'')::uuid;
    v_owner := nullif(to_jsonb(NEW)->>v_column,'')::uuid;
    if v_old_owner is distinct from v_owner then
      select exists (
        select 1 from account_deletion_private.retention_permits p
        where p.transaction_id=txid_current()
          and p.user_id=v_old_owner
          and p.table_name=tg_table_name
          and p.operation='UPDATE'
      ) into v_permitted;
      if v_owner is null and v_permitted then return NEW; end if;
      raise exception 'Reviewer ownership cannot be changed';
    end if;
  end if;

  if v_role<>'service_role' then
    raise exception 'Service role required';
  end if;
  if v_owner is null then return NEW; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,928374));
  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_owner and d.state='frozen'
  ) into v_frozen;
  if v_frozen then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;
  return NEW;
end;
$fn$;
revoke all on function public.enforce_reviewer_identity_lifecycle_barrier() from public,anon,authenticated,service_role;

drop trigger if exists curriculum_reviewer_lifecycle_barrier on public.curriculum_verification_events;
create trigger curriculum_reviewer_lifecycle_barrier before insert or update on public.curriculum_verification_events
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('reviewer_id');

drop trigger if exists generated_course_draft_approver_lifecycle_barrier on public.generated_course_drafts;
create trigger generated_course_draft_approver_lifecycle_barrier before insert or update on public.generated_course_drafts
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('approved_by');

drop trigger if exists content_reviewer_lifecycle_barrier on public.content_reviews;
create trigger content_reviewer_lifecycle_barrier before insert or update on public.content_reviews
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('reviewer_id');

drop trigger if exists exam_topic_reviewer_lifecycle_barrier on public.exam_question_topic_proposals;
create trigger exam_topic_reviewer_lifecycle_barrier before insert or update on public.exam_question_topic_proposals
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('reviewer_id');

drop trigger if exists generated_course_approver_lifecycle_barrier on public.generated_course_approvals;
create trigger generated_course_approver_lifecycle_barrier before insert or update on public.generated_course_approvals
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('approved_by');

-- WhatsApp receipts are created before/around identity resolution. Associate
-- them with an active linked account at insert or first completion update, so
-- account-owned message content can be purged without guessing from phone IDs.
create or replace function public.enforce_channel_receipt_lifecycle_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_role text := coalesce(auth.role(),'');
  v_owner uuid;
  v_identity_user uuid;
  v_frozen boolean;
  v_permitted boolean;
begin
  if tg_op='DELETE' then
    v_owner := OLD.user_id;
    if v_owner is not null then
      select exists (
        select 1 from account_deletion_private.cleanup_permits p
        where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
      ) into v_permitted;
      if v_permitted then return OLD; end if;
    end if;
    if v_role<>'service_role' then raise exception 'Service role required'; end if;
    if v_owner is null then return OLD; end if;
  else
    if v_role<>'service_role' then raise exception 'Service role required'; end if;

    if tg_op='INSERT' then
      select i.user_id into v_identity_user
      from public.platform_channel_identities i
      where i.channel=NEW.channel
        and i.external_user_id=NEW.external_user_id
        and i.status='active'
      limit 1;
      if NEW.user_id is not null and NEW.user_id is distinct from v_identity_user then
        raise exception 'Receipt owner does not match linked channel identity';
      end if;
      NEW.user_id := v_identity_user;
      v_owner := v_identity_user;
    else
      if OLD.user_id is not null then
        if NEW.user_id is distinct from OLD.user_id then
          raise exception 'Receipt ownership cannot be changed';
        end if;
        v_owner := OLD.user_id;
      else
        select i.user_id into v_identity_user
        from public.platform_channel_identities i
        where i.channel=NEW.channel
          and i.external_user_id=NEW.external_user_id
          and i.status='active'
        limit 1;
        if NEW.user_id is not null and NEW.user_id is distinct from v_identity_user then
          raise exception 'Receipt owner does not match linked channel identity';
        end if;
        NEW.user_id := v_identity_user;
        v_owner := v_identity_user;
      end if;
    end if;

    if v_owner is null then return NEW; end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,928374));
  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_owner and d.state='frozen'
  ) into v_frozen;
  if v_frozen then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  if tg_op='DELETE' then return OLD; else return NEW; end if;
end;
$fn$;
revoke all on function public.enforce_channel_receipt_lifecycle_barrier() from public,anon,authenticated,service_role;
drop trigger if exists account_deletion_receipt_barrier on public.platform_channel_message_receipts;
create trigger account_deletion_receipt_barrier before insert or update or delete on public.platform_channel_message_receipts
for each row execute function public.enforce_channel_receipt_lifecycle_barrier();

-- Auth deletion is permitted only after lifecycle freeze. Its private permits
-- authorize exact-row deletion and one table-scoped challenge-history update.
create or replace function public.purge_account_ai_analytics_before_auth_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
begin
  if not exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=old.id and d.state='frozen'
  ) then
    raise exception 'Account must be frozen before Auth deletion';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(old.id::text, 928374));
  insert into account_deletion_private.cleanup_permits(transaction_id,user_id,operation)
  values(txid_current(),old.id,'DELETE')
  on conflict (transaction_id,user_id,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'challenge_attempts','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'ai_anomalies','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'generated_course_approvals','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'curriculum_verification_events','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'content_reviews','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'exam_question_topic_proposals','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'generated_course_drafts','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;
  insert into account_deletion_private.retention_permits(transaction_id,user_id,table_name,operation)
  values(txid_current(),old.id,'user_roles','UPDATE')
  on conflict (transaction_id,user_id,table_name,operation) do nothing;

  -- The challenge row is shared history. Keep its score/content, but remove the
  -- departing challenger's display name before the FK clears challenger_id.
  update public.challenges
     set challenger_name='Former learner'
   where challenger_id=old.id;

  delete from public.platform_channel_message_receipts where user_id=old.id;
  delete from public.platform_channel_identities where user_id=old.id;
  delete from public.platform_channel_link_codes where user_id=old.id;

  delete from public.ai_usage_logs where user_id=old.id;
  delete from public.traction_events where user_id=old.id;
  delete from public.exam_logs where user_id=old.id::text;
  delete from public.exam_results where user_id=old.id;
  delete from public.feedback where user_id=old.id;
  delete from public.survey_responses where user_id=old.id;
  delete from public.export_logs where user_id=old.id;
  delete from public.generated_course_drafts where user_id=old.id;
  delete from public.insights_archive where user_id=old.id;
  delete from public.daily_focus where user_id=old.id;
  delete from public.learning_events where user_id=old.id;
  delete from public.revisions where user_id=old.id;
  delete from public.topic_mastery where user_id=old.id;
  delete from public.user_careers where user_id=old.id;
  delete from public.user_cortex where user_id=old.id;
  update public.challenge_attempts
     set user_id=null,user_name='Former learner'
   where user_id=old.id;
  update public.ai_anomalies
     set user_id=null,description='Anomaly record retained without account attribution',recommendation=null
   where user_id=old.id;
  update public.generated_course_approvals
     set approved_by=null,approved_by_label='Former reviewer'
   where approved_by=old.id;
  update public.generated_course_drafts
     set approved_by=null,approved_by_label='Former reviewer'
   where approved_by=old.id;
  update public.user_roles
     set assigned_by=null,
         assigned_by_label='Former administrator',
         assigned_by_departed_at=coalesce(assigned_by_departed_at,now())
   where assigned_by=old.id;
  update public.curriculum_verification_events
     set reviewer_id=null,reviewer_label='Former reviewer'
   where reviewer_id=old.id;
  update public.content_reviews
     set reviewer_id=null,reviewer_label='Former reviewer'
   where reviewer_id=old.id;
  update public.exam_question_topic_proposals
     set reviewer_id=null,reviewer_label='Former reviewer'
   where reviewer_id=old.id;

  return old;
end;
$fn$;
revoke all on function public.purge_account_ai_analytics_before_auth_delete() from public,anon,authenticated,service_role;
drop trigger if exists auth_user_ai_analytics_departure on auth.users;
create trigger auth_user_ai_analytics_departure before delete on auth.users
for each row execute function public.purge_account_ai_analytics_before_auth_delete();



-- profiles is keyed by profiles.id (the Auth user ID), not user_id. Guard it
-- separately so direct XP/profile RPCs cannot mutate the root learner record
-- after a lifecycle freeze. Auth's cascading profile DELETE is allowed only
-- through the transaction-bound cleanup permit created by the BEFORE DELETE
-- Auth trigger below.
create or replace function public.enforce_profile_account_deletion_write_barrier()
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
  if tg_op='DELETE' then
    v_owner := OLD.id;
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current()
        and p.user_id=v_owner
        and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
    raise exception 'Profile deletion requires an account cleanup permit';
  end if;

  v_owner := NEW.id;
  if v_owner is null then raise exception 'Profile requires an Auth account identity'; end if;
  if tg_op='UPDATE' and OLD.id is distinct from NEW.id then
    raise exception 'Profile ownership cannot be changed';
  end if;

  if v_role='authenticated' then
    if v_actor is null or v_actor is distinct from v_owner then
      raise exception 'Profile ownership does not match authenticated user';
    end if;
  elsif v_role='service_role' then
    null;
  elsif tg_op='INSERT' and v_actor is null and v_role in ('','supabase_auth_admin')
        and exists(select 1 from auth.users u where u.id=v_owner) then
    -- The Auth user-creation trigger inserts the initial profile in the same
    -- transaction as auth.users. No other unauthenticated profile write passes.
    null;
  else
    raise exception 'Authenticated or trusted account-creation role required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,928374));
  select exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_owner and d.state='frozen'
  ) into v_frozen;
  if v_frozen then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  return NEW;
end;
$fn$;

revoke all on function public.enforce_profile_account_deletion_write_barrier() from public,anon,authenticated,service_role;
drop trigger if exists account_deletion_profile_write_barrier on public.profiles;
create trigger account_deletion_profile_write_barrier
before insert or update or delete on public.profiles
for each row execute function public.enforce_profile_account_deletion_write_barrier();


-- Relationship rows are account-attributed even though the institution,
-- group, or announcement itself is shared. Check both the affected account
-- and the authenticated actor, with deterministic lock ordering.
create or replace function public.enforce_account_relationship_write_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_role text := coalesce(auth.role(),'');
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_lock_user uuid;
  v_permitted boolean;
begin
  if tg_op='DELETE' then
    v_owner := OLD.user_id;
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  else
    if tg_op='UPDATE' and OLD.user_id is distinct from NEW.user_id then
      raise exception 'Relationship account ownership cannot be changed';
    end if;
    v_owner := NEW.user_id;
  end if;

  if v_owner is null then raise exception 'Relationship requires an account identity'; end if;
  if v_role='authenticated' then
    if v_actor is null then raise exception 'Authentication required'; end if;
  elsif v_role<>'service_role' then
    raise exception 'Authenticated or service role required';
  end if;

  for v_lock_user in
    select distinct candidate
    from unnest(array[v_owner,v_actor]) as ids(candidate)
    where candidate is not null
    order by candidate
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_lock_user::text,928374));
  end loop;

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.state='frozen' and d.user_id in (v_owner,v_actor)
  ) then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  if tg_op='DELETE' then return OLD; else return NEW; end if;
end;
$fn$;
revoke all on function public.enforce_account_relationship_write_barrier() from public,anon,authenticated,service_role;

drop trigger if exists account_deletion_write_barrier on public.platform_institution_members;
create trigger account_deletion_write_barrier before insert or update or delete on public.platform_institution_members
for each row execute function public.enforce_account_relationship_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.platform_group_members;
create trigger account_deletion_write_barrier before insert or update or delete on public.platform_group_members
for each row execute function public.enforce_account_relationship_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.school_announcement_recipients;
create trigger account_deletion_write_barrier before insert or update or delete on public.school_announcement_recipients
for each row execute function public.enforce_account_relationship_write_barrier();


-- Role assignments have two account identities: the recipient and the
-- administrator who assigned the role. Fence both, while allowing only the
-- transaction-scoped neutral-attribution update during Auth deletion.
create or replace function public.enforce_user_role_account_deletion_barrier()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, account_deletion_private
as $fn$
declare
  v_role text := coalesce(auth.role(),'');
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_assigner uuid;
  v_old_assigner uuid;
  v_lock_user uuid;
  v_permitted boolean;
begin
  if tg_op='DELETE' then
    v_owner := OLD.user_id;
    select exists (
      select 1 from account_deletion_private.cleanup_permits p
      where p.transaction_id=txid_current() and p.user_id=v_owner and p.operation='DELETE'
    ) into v_permitted;
    if v_permitted then return OLD; end if;
  else
    v_owner := NEW.user_id;
    if v_owner is null then raise exception 'Role assignment requires an account identity'; end if;
    if tg_op='UPDATE' and OLD.user_id is distinct from NEW.user_id then
      raise exception 'Role assignment ownership cannot be changed';
    end if;

    if tg_op='UPDATE' and OLD.assigned_by is not null and NEW.assigned_by is null
       and NEW.assigned_by_label='Former administrator'
       and NEW.assigned_by_departed_at is not null then
      select exists (
        select 1 from account_deletion_private.retention_permits p
        where p.transaction_id=txid_current()
          and p.user_id=OLD.assigned_by
          and p.table_name='user_roles'
          and p.operation='UPDATE'
      ) into v_permitted;
      if v_permitted then
        if (to_jsonb(NEW)-'assigned_by'-'assigned_by_label'-'assigned_by_departed_at')
           is distinct from
           (to_jsonb(OLD)-'assigned_by'-'assigned_by_label'-'assigned_by_departed_at') then
          raise exception 'Only role-assigner attribution may be neutralized';
        end if;
        return NEW;
      end if;
    end if;
    v_assigner := NEW.assigned_by;
  end if;

  if v_role='authenticated' then
    if v_actor is null then raise exception 'Authentication required'; end if;
    if v_actor is distinct from v_owner and not public.is_current_user_admin() then
      raise exception 'Administrator access required for another account role assignment';
    end if;
  elsif v_role<>'service_role' then
    raise exception 'Authenticated or service role required';
  end if;

  for v_lock_user in
    select distinct candidate
    from unnest(array[v_owner,v_actor,v_assigner]) as ids(candidate)
    where candidate is not null
    order by candidate
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_lock_user::text,928374));
  end loop;

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.state='frozen' and d.user_id in (v_owner,v_actor,v_assigner)
  ) then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  if tg_op='DELETE' then return OLD; else return NEW; end if;
end;
$fn$;
revoke all on function public.enforce_user_role_account_deletion_barrier() from public,anon,authenticated,service_role;
drop trigger if exists account_deletion_write_barrier on public.user_roles;
create trigger account_deletion_write_barrier before insert or update or delete on public.user_roles
for each row execute function public.enforce_user_role_account_deletion_barrier();
