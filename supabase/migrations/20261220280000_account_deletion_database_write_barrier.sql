-- Database-level account lifecycle barrier for account-owned records and
-- audited shared/institutional write paths. Shared records are retained under
-- their own policies; writes by frozen actors and deliveries to frozen owners
-- are fenced without deleting another account's institutional history.
-- Requires account_deletion_lifecycle and the shared advisory-lock seed from
-- 20261220180000_atomic_exam_outbox_deletion_fence.sql.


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
  v_allow_authenticated boolean := coalesce(tg_argv[1],'false')='true';
  v_role text := coalesce(auth.role(),'');
  v_actor uuid := auth.uid();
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

  if v_role='authenticated' then
    if not v_allow_authenticated or v_actor is null or v_actor is distinct from v_owner
       or not (public.has_role(v_actor,'teacher') or public.has_role(v_actor,'admin')) then
      raise exception 'Authenticated reviewer must own the record and have a teacher or admin role';
    end if;
  elsif v_role<>'service_role' then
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
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('reviewer_id','true');

-- The teacher-invite API uses the authenticated admin client. Fence creation
-- by the creator identity; Auth FKs handle creator deletion and used_by nulling.
drop trigger if exists teacher_invite_creator_lifecycle_barrier on public.teacher_invites;
create trigger teacher_invite_creator_lifecycle_barrier before insert on public.teacher_invites
for each row execute function public.enforce_reviewer_identity_lifecycle_barrier('created_by','true');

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
     set reviewer_id=null,reviewer_label='Former reviewer',note=null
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
set search_path = pg_catalog, public, auth
as $fn$
declare
  v_role text := coalesce(auth.role(),'');
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_lock_user uuid;
begin
  if tg_op='UPDATE' and OLD.user_id is distinct from NEW.user_id then
    raise exception 'Relationship account ownership cannot be changed';
  end if;
  v_owner := NEW.user_id;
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

  if v_actor is not null and exists (
    select 1 from public.account_deletion_lifecycle d
    where d.state='frozen' and d.user_id=v_actor
  ) then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.state='frozen' and d.user_id=v_owner
  ) then
    -- A shared announcement should still publish to active recipients when
    -- one recipient is already frozen for deletion. Skip only that delivery
    -- row; never create or update it for the frozen account.
    if tg_table_name='school_announcement_recipients' and tg_op='INSERT' then
      return null;
    end if;
    raise exception using errcode='P0001',message='Account is frozen';
  end if;

  return NEW;
end;
$fn$;
revoke all on function public.enforce_account_relationship_write_barrier() from public,anon,authenticated,service_role;

drop trigger if exists account_deletion_write_barrier on public.platform_institution_members;
create trigger account_deletion_write_barrier before insert or update on public.platform_institution_members
for each row execute function public.enforce_account_relationship_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.platform_group_members;
create trigger account_deletion_write_barrier before insert or update on public.platform_group_members
for each row execute function public.enforce_account_relationship_write_barrier();

drop trigger if exists account_deletion_write_barrier on public.school_announcement_recipients;
create trigger account_deletion_write_barrier before insert or update on public.school_announcement_recipients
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
  v_owner uuid := NEW.user_id;
  v_assigner uuid := NEW.assigned_by;
  v_lock_user uuid;
  v_permitted boolean;
begin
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

  return NEW;
end;
$fn$;
revoke all on function public.enforce_user_role_account_deletion_barrier() from public,anon,authenticated,service_role;
drop trigger if exists account_deletion_write_barrier on public.user_roles;
create trigger account_deletion_write_barrier before insert or update on public.user_roles
for each row execute function public.enforce_user_role_account_deletion_barrier();


-- Shared school/institution RPCs must reject a frozen initiating account.
create or replace function public.lock_active_account_for_write()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text,928374));
  if exists(select 1 from public.account_deletion_lifecycle d where d.user_id=v_user and d.state='frozen') then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;
end;
$fn$;
revoke all on function public.lock_active_account_for_write() from public,anon;
grant execute on function public.lock_active_account_for_write() to authenticated;

-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.create_institution_group(p_institution_id uuid, p_name text, p_group_type text, p_parent_group_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_group_id uuid;
begin
  perform public.lock_active_account_for_write();
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if length(btrim(coalesce(p_name, ''))) not between 2 and 100 then
        raise exception 'Group name must contain 2 to 100 characters' using errcode = '22023';
    end if;
    if p_group_type is null or p_group_type not in ('class','cohort','department','programme','course','club','study_group','other') then
        raise exception 'Unsupported group type' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    if p_parent_group_id is not null and not exists (
        select 1 from public.platform_groups g where g.id = p_parent_group_id and g.institution_id = p_institution_id
    ) then raise exception 'Parent group must belong to the same institution' using errcode = '22023'; end if;

    insert into public.platform_groups(institution_id, parent_group_id, name, group_type)
    values (p_institution_id, p_parent_group_id, btrim(p_name), p_group_type)
    returning id into v_group_id;

    insert into public.platform_group_members(group_id, user_id, membership_role, status)
    values (v_group_id, auth.uid(), 'administrator', 'active')
    on conflict (group_id, user_id) do update
       set membership_role = 'administrator', status = 'active', updated_at = now();
    return v_group_id;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.create_school_institution(p_name text, p_institution_type text DEFAULT 'school'::text, p_country_code text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
    v_user_id uuid := auth.uid();
    v_institution_id uuid;
    v_name text := btrim(coalesce(p_name, ''));
    v_type text := lower(btrim(coalesce(p_institution_type, 'school')));
    v_country text := upper(btrim(coalesce(p_country_code, '')));
begin
  perform public.lock_active_account_for_write();
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '28000';
    end if;
    if length(v_name) not between 2 and 120 then
        raise exception 'Institution name must contain 2 to 120 characters' using errcode = '22023';
    end if;
    if v_type not in ('school','university','polytechnic','college','tvet','vocational','training','organization') then
        raise exception 'Unsupported institution type' using errcode = '22023';
    end if;
    if v_country <> '' and v_country !~ '^[A-Z]{2}$' then
        raise exception 'Country code must be a two-letter ISO code' using errcode = '22023';
    end if;

    perform 1 from auth.users u
    where u.id = v_user_id and u.email_confirmed_at is not null
    for update;
    if not found then
        raise exception 'Verify your email address before creating an institution' using errcode = '42501';
    end if;

    if exists (
        select 1 from public.platform_institution_members im
        where im.user_id = v_user_id and im.membership_role = 'administrator' and im.status = 'active'
    ) then
        raise exception 'This account already administers an institution' using errcode = '23505';
    end if;

    insert into public.platform_institutions(name, institution_type, country_code, metadata)
    values (
        v_name, v_type, nullif(v_country, ''),
        jsonb_build_object('created_by', v_user_id, 'created_via', 'self_service')
    )
    returning id into v_institution_id;

    insert into public.platform_institution_members(institution_id, user_id, membership_role, status)
    values (v_institution_id, v_user_id, 'administrator', 'active');

    return v_institution_id;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.mark_teacher_learner_messages_read(p_conversation_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_user uuid:=auth.uid(); v_count integer;
begin
  perform public.lock_active_account_for_write();
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.teacher_learner_conversations where id=p_conversation_id and (teacher_id=v_user or learner_id=v_user)) then raise exception 'Conversation not found or access denied'; end if;
 update public.teacher_learner_messages set read_at=now() where conversation_id=p_conversation_id and sender_id<>v_user and read_at is null;
 get diagnostics v_count=row_count;
 update public.app_notifications set read_at=now() where user_id=v_user and read_at is null and metadata->>'conversationId'=p_conversation_id::text;
 return v_count;
end $function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.publish_school_announcement(p_institution_id uuid, p_title text, p_body text, p_group_id uuid DEFAULT NULL::uuid, p_priority text DEFAULT 'normal'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_announcement_id uuid;
  v_role text;
begin
  perform public.lock_active_account_for_write();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if char_length(btrim(coalesce(p_title,''))) not between 3 and 180 then
    raise exception 'Announcement title must be 3 to 180 characters';
  end if;
  if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then
    raise exception 'Announcement body must be 1 to 8000 characters';
  end if;
  if coalesce(p_priority,'normal') not in ('normal','high','urgent') then
    raise exception 'Invalid announcement priority';
  end if;

  select membership_role into v_role
  from public.platform_institution_members
  where institution_id = p_institution_id
    and user_id = v_user_id
    and status = 'active';

  if v_role is null then
    raise exception 'Active institution membership required';
  end if;

  if p_group_id is null then
    if v_role not in ('administrator','staff') then
      raise exception 'Only institution administrators or staff can publish institution-wide announcements';
    end if;
  else
    if not exists (
      select 1
      from public.platform_groups g
      join public.platform_group_members gm on gm.group_id = g.id
      where g.id = p_group_id
        and g.institution_id = p_institution_id
        and gm.user_id = v_user_id
        and gm.status = 'active'
        and gm.membership_role in ('teacher','administrator')
    ) and v_role not in ('administrator','staff') then
      raise exception 'Active teacher membership in the target group is required';
    end if;
  end if;

  insert into public.school_announcements
    (institution_id, group_id, author_id, title, body, priority)
  values
    (p_institution_id, p_group_id, v_user_id, btrim(p_title), btrim(p_body), coalesce(p_priority,'normal'))
  returning id into v_announcement_id;

  if p_group_id is null then
    insert into public.school_announcement_recipients (announcement_id, user_id)
    select v_announcement_id, im.user_id
    from public.platform_institution_members im
    where im.institution_id = p_institution_id
      and im.status = 'active'
      and im.user_id <> v_user_id
    on conflict do nothing;
  else
    insert into public.school_announcement_recipients (announcement_id, user_id)
    select v_announcement_id, gm.user_id
    from public.platform_group_members gm
    where gm.group_id = p_group_id
      and gm.status = 'active'
      and gm.user_id <> v_user_id
    on conflict do nothing;
  end if;

  return v_announcement_id;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.redeem_teacher_invite(invite_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_invite uuid;
  v_role uuid;
begin
  perform public.lock_active_account_for_write();
  if auth.uid() is null then
    raise exception 'redeem_teacher_invite: unauthenticated call';
  end if;

  update public.teacher_invites
     set used_by = auth.uid(), used_at = now()
   where code_hash = encode(sha256(convert_to(invite_code, 'utf8')), 'hex')
     and used_at is null
     and expires_at > now()
  returning id into v_invite;

  if v_invite is null then
    return false;
  end if;

  select id into v_role from public.roles where name = 'teacher';
  if v_role is null then
    raise exception 'redeem_teacher_invite: teacher role missing';
  end if;

  insert into public.user_roles (user_id, role_id, assigned_by)
  values (auth.uid(), v_role, (select created_by from public.teacher_invites where id = v_invite))
  on conflict (user_id, role_id) do nothing;

  return true;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.reply_teacher_learner_conversation(p_conversation_id uuid, p_body text, p_message_kind text DEFAULT 'message'::text, p_context_label text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_message_id uuid;
  v_conversation public.teacher_learner_conversations%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then raise exception 'Message must be 1 to 8000 characters'; end if;
  if coalesce(p_message_kind,'message') not in ('message','feedback','question','work_review','check_in','next_steps') then raise exception 'Invalid message type'; end if;

  select * into v_conversation
  from public.teacher_learner_conversations
  where id = p_conversation_id
    and (teacher_id = v_user_id or learner_id = v_user_id)
  for update;
  if not found then raise exception 'Conversation not found or access denied'; end if;
  perform public.lock_active_account_pair_for_write(
    case when v_conversation.teacher_id=v_user_id then v_conversation.learner_id else v_conversation.teacher_id end
  );
  if v_conversation.status <> 'open' then raise exception 'This conversation is not open for replies'; end if;

  insert into public.teacher_learner_messages
    (conversation_id, sender_id, message_kind, body, context_label)
  values
    (p_conversation_id, v_user_id, coalesce(p_message_kind,'message'),
     btrim(p_body), nullif(btrim(coalesce(p_context_label,'')),''))
  returning id into v_message_id;

  update public.teacher_learner_conversations
  set last_message_at = now(), updated_at = now()
  where id = p_conversation_id;
  return v_message_id;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.save_school_attendance(p_institution_id uuid, p_group_id uuid, p_attendance_date date, p_records jsonb, p_subject text DEFAULT ''::text, p_notes text DEFAULT ''::text, p_publish boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    v_user_id uuid := auth.uid();
    v_session_id uuid;
    v_is_admin boolean;
    v_expected_count integer;
    v_record_count integer;
    v_distinct_count integer;
    v_record jsonb;
    v_learner_id uuid;
    v_status text;
    v_subject text := btrim(coalesce(p_subject, ''));
    v_notes text := btrim(coalesce(p_notes, ''));
    v_publish boolean := coalesce(p_publish, false);
begin
  perform public.lock_active_account_for_write();
    if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if p_attendance_date is null or p_attendance_date > current_date + 1 or p_attendance_date < current_date - 366 then
        raise exception 'Attendance date must be within the last 366 days and no more than one day ahead' using errcode = '22023';
    end if;
    if length(v_subject) > 100 or length(v_notes) > 1000 then
        raise exception 'Subject or notes exceed the allowed length' using errcode = '22023';
    end if;
    if p_records is null or jsonb_typeof(p_records) <> 'array' then
        raise exception 'Attendance records must be a JSON array' using errcode = '22023';
    end if;
    v_record_count := jsonb_array_length(p_records);
    if v_record_count < 1 or v_record_count > 500 then
        raise exception 'Attendance must include between 1 and 500 learners' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.platform_groups g
        where g.id = p_group_id and g.institution_id = p_institution_id
    ) then raise exception 'Group does not belong to this institution' using errcode = '22023'; end if;

    select exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = v_user_id
          and im.status = 'active' and im.membership_role in ('administrator','staff')
    ) into v_is_admin;

    if not v_is_admin and (
        not exists (
            select 1 from public.platform_institution_members im
            where im.institution_id = p_institution_id and im.user_id = v_user_id
              and im.status = 'active' and im.membership_role in ('teacher','tutor')
        )
        or not exists (
            select 1 from public.platform_group_members gm
            where gm.group_id = p_group_id and gm.user_id = v_user_id
              and gm.status = 'active' and gm.membership_role in ('teacher','tutor')
        )
    ) then raise exception 'Active teacher or administrator access to this group is required' using errcode = '42501'; end if;

    select count(*) into v_expected_count
    from public.platform_group_members gm
    where gm.group_id = p_group_id and gm.status = 'active' and gm.membership_role = 'student';

    select count(distinct e.value->>'user_id') into v_distinct_count
    from jsonb_array_elements(p_records) e;
    if v_distinct_count <> v_record_count or v_record_count <> v_expected_count then
        raise exception 'Provide exactly one attendance status for every active learner in this group' using errcode = '22023';
    end if;

    insert into public.school_attendance_sessions as existing(
        institution_id, group_id, attendance_date, subject, notes, status,
        created_by, updated_by, published_at
    )
    values (
        p_institution_id, p_group_id, p_attendance_date, v_subject, v_notes,
        case when v_publish then 'published' else 'draft' end,
        v_user_id, v_user_id, case when v_publish then now() else null end
    )
    on conflict (group_id, attendance_date, subject) do update
       set notes = excluded.notes,
           status = case when v_publish then 'published' else existing.status end,
           updated_by = v_user_id,
           updated_at = now(),
           published_at = case when v_publish then coalesce(existing.published_at, now())
                               else existing.published_at end
    returning id into v_session_id;

    for v_record in select value from jsonb_array_elements(p_records)
    loop
        begin
            v_learner_id := (v_record->>'user_id')::uuid;
        exception when others then
            raise exception 'Each attendance record must contain a valid user_id' using errcode = '22023';
        end;
        v_status := v_record->>'status';
        if v_status is null or v_status not in ('present','absent','late','excused') then
            raise exception 'Attendance status must be present, absent, late or excused' using errcode = '22023';
        end if;
        if not exists (
            select 1 from public.platform_group_members gm
            where gm.group_id = p_group_id and gm.user_id = v_learner_id
              and gm.status = 'active' and gm.membership_role = 'student'
        ) then raise exception 'Attendance can only be recorded for active learners in this group' using errcode = '42501'; end if;

        insert into public.school_attendance_records(
            session_id, learner_id, attendance_status, note, marked_by
        )
        values (
            v_session_id, v_learner_id, v_status, left(coalesce(v_record->>'note',''), 1000), v_user_id
        )
        on conflict (session_id, learner_id) do update
           set attendance_status = excluded.attendance_status,
               note = excluded.note,
               marked_by = v_user_id,
               updated_at = now();
    end loop;

    if v_publish then
        insert into public.app_notifications(
            user_id, type, priority, title, body, href, expires_at, metadata, dedupe_key
        )
        select r.learner_id, 'attendance', 'normal', 'Attendance recorded',
               'Your attendance for ' || to_char(p_attendance_date, 'DD Mon YYYY') || ' has been recorded.',
               '/notifications', now() + interval '30 days',
               jsonb_build_object('institution_id', p_institution_id, 'group_id', p_group_id, 'session_id', v_session_id),
               'school-attendance:' || v_session_id::text || ':' || r.learner_id::text
        from public.school_attendance_records r
        where r.session_id = v_session_id
        on conflict do nothing;
    end if;
    return v_session_id;
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.set_institution_group_member(p_institution_id uuid, p_group_id uuid, p_user_id uuid, p_membership_role text, p_status text DEFAULT 'active'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform public.lock_active_account_for_write();
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    if not exists (select 1 from public.platform_groups g where g.id = p_group_id and g.institution_id = p_institution_id) then
        raise exception 'Group does not belong to this institution' using errcode = '22023';
    end if;
    if p_membership_role is null or p_membership_role not in ('student','teacher','parent','guardian','tutor','administrator','staff') then
        raise exception 'Unsupported group role' using errcode = '22023';
    end if;
    if p_status is null or p_status not in ('pending','active','suspended','revoked') then
        raise exception 'Unsupported membership status' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = p_user_id
          and im.status = 'active' and im.membership_role = p_membership_role
    ) then raise exception 'User must have a matching active institution membership first' using errcode = '22023'; end if;

    insert into public.platform_group_members(group_id, user_id, membership_role, status)
    values (p_group_id, p_user_id, p_membership_role, p_status)
    on conflict (group_id, user_id) do update
       set membership_role = excluded.membership_role, status = excluded.status, updated_at = now();
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.set_institution_member(p_institution_id uuid, p_user_id uuid, p_membership_role text, p_status text DEFAULT 'active'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform public.lock_active_account_for_write();
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
    if not exists (
        select 1 from public.platform_institution_members im
        where im.institution_id = p_institution_id and im.user_id = auth.uid()
          and im.status = 'active' and im.membership_role = 'administrator'
    ) then raise exception 'Institution administrator access required' using errcode = '42501'; end if;
    if p_membership_role is null or p_membership_role not in ('student','teacher','parent','guardian','tutor','administrator','staff','content_author') then
        raise exception 'Unsupported institution role' using errcode = '22023';
    end if;
    if p_status is null or p_status not in ('pending','active','suspended','revoked') then
        raise exception 'Unsupported membership status' using errcode = '22023';
    end if;
    if not exists (select 1 from auth.users u where u.id = p_user_id) then
        raise exception 'User account not found' using errcode = 'P0002';
    end if;
    if p_user_id = auth.uid() and (p_membership_role <> 'administrator' or p_status <> 'active') then
        raise exception 'You cannot remove or downgrade your own active administrator access'
            using errcode = '42501';
    end if;

    insert into public.platform_institution_members(institution_id, user_id, membership_role, status)
    values (p_institution_id, p_user_id, p_membership_role, p_status)
    on conflict (institution_id, user_id) do update
       set membership_role = excluded.membership_role, status = excluded.status, updated_at = now();
end;
$function$;


-- Account lifecycle fence: this SECURITY DEFINER write path must lock and reject a frozen actor.
CREATE OR REPLACE FUNCTION public.start_teacher_learner_conversation(p_institution_id uuid, p_group_id uuid, p_learner_id uuid, p_body text, p_message_kind text DEFAULT 'message'::text, p_subject text DEFAULT NULL::text, p_topic text DEFAULT NULL::text, p_context_label text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_teacher uuid:=auth.uid(); v_id uuid; v_tr text; v_lr text;
begin
 perform public.lock_active_account_pair_for_write(p_learner_id);
 if v_teacher is null then raise exception 'Authentication required'; end if;
 if p_learner_id=v_teacher then raise exception 'A conversation must have two participants'; end if;
 if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then raise exception 'Message must be 1 to 8000 characters'; end if;
 if coalesce(p_message_kind,'message') not in ('message','feedback','question','work_review','check_in','next_steps') then raise exception 'Invalid message type'; end if;
 select membership_role into v_tr from public.platform_institution_members where institution_id=p_institution_id and user_id=v_teacher and status='active';
 select membership_role into v_lr from public.platform_institution_members where institution_id=p_institution_id and user_id=p_learner_id and status='active';
 if v_tr is null or v_tr not in ('teacher','tutor','administrator','staff') then raise exception 'An active teacher membership is required'; end if;
 if v_lr is distinct from 'student' then raise exception 'The recipient must be an active learner in this institution'; end if;
 if not exists(select 1 from public.platform_groups g join public.platform_group_members tm on tm.group_id=g.id join public.platform_group_members lm on lm.group_id=g.id where g.id=p_group_id and g.institution_id=p_institution_id and tm.user_id=v_teacher and tm.status='active' and tm.membership_role in ('teacher','tutor','administrator') and lm.user_id=p_learner_id and lm.status='active' and lm.membership_role='student') then raise exception 'Teacher and learner must share an active class or group'; end if;
 insert into public.teacher_learner_conversations(institution_id,group_id,teacher_id,learner_id,subject,topic) values(p_institution_id,p_group_id,v_teacher,p_learner_id,nullif(btrim(coalesce(p_subject,'')),''),nullif(btrim(coalesce(p_topic,'')),'')) returning id into v_id;
 insert into public.teacher_learner_messages(conversation_id,sender_id,message_kind,body,context_label) values(v_id,v_teacher,coalesce(p_message_kind,'message'),btrim(p_body),nullif(btrim(coalesce(p_context_label,'')),''));
 return v_id;
end $function$;


-- Shared conversation writes affect both participants, so lock both accounts.
create or replace function public.lock_active_account_pair_for_write(p_related_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_actor uuid := auth.uid();
  v_lock_user uuid;
begin
  if v_actor is null or p_related_user_id is null then
    raise exception 'Authenticated account identities are required';
  end if;
  for v_lock_user in
    select distinct candidate
    from unnest(array[v_actor,p_related_user_id]) as ids(candidate)
    where candidate is not null
    order by candidate
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_lock_user::text,928374));
  end loop;
  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.state='frozen' and d.user_id in (v_actor,p_related_user_id)
  ) then
    raise exception using errcode='P0001',message='Account is frozen';
  end if;
end;
$fn$;
revoke all on function public.lock_active_account_pair_for_write(uuid) from public,anon;
grant execute on function public.lock_active_account_pair_for_write(uuid) to authenticated;

