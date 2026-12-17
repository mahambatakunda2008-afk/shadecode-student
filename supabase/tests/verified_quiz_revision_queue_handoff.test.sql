-- Contract check for the verified lesson quiz -> revision queue transaction.
-- Run with psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verified_quiz_revision_queue_handoff.test.sql
begin;
do $$
declare
  v_definition text;
  v_source_check text;
  v_progress_definition text;
  v_evidence_index text;
begin
  select pg_get_functiondef(
    'public.complete_lesson_quiz_attempt(uuid)'::regprocedure
  ) into v_definition;

  if position('insert into public.revision_queue' in lower(v_definition)) = 0 then
    raise exception 'Verified lesson quiz completion does not enqueue weak topics';
  end if;
  if position('v_topic_key is not null' in lower(v_definition)) = 0
     or position('v_topic_label is not null' in lower(v_definition)) = 0 then
    raise exception 'Revision queue handoff is not gated on a verified topic mapping';
  end if;
  if position('v_score < 50' in lower(v_definition)) = 0 then
    raise exception 'Revision queue handoff is missing the weak-quiz threshold';
  end if;
  if position('revision_queue_user_topic_subject_unique' in lower(v_definition)) = 0 then
    raise exception 'Revision queue handoff is not conflict-safe';
  end if;
  if position('if v_attempt.status = ''completed'' then return v_attempt.result' in lower(v_definition)) = 0 then
    raise exception 'Completed-attempt idempotency guard is missing';
  end if;

  if position('apply_verified_spaced_revision_progress' in lower(v_definition)) = 0 then
    raise exception 'Quiz completion does not invoke verified spaced-retrieval progression';
  end if;

  select indexdef into v_evidence_index
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'cortex_events'
    and indexname = 'cortex_events_verified_quiz_topic_attempt_idx';
  if v_evidence_index is null then
    raise exception 'Verified quiz topic evidence index is missing';
  end if;

  select pg_get_functiondef(
    'public.apply_verified_spaced_revision_progress(uuid,text,text,uuid,integer)'::regprocedure
  ) into v_progress_definition;

  if position('bool_and(ce.data#>>''{metadata,correct}'' = ''true'')' in lower(v_progress_definition)) = 0 then
    raise exception 'Revision progression does not require every question in an attempt to be correct';
  end if;
  if position('v_attempt_count < 3' in lower(v_progress_definition)) = 0
     or position('interval ''2 days''' in lower(v_progress_definition)) = 0 then
    raise exception 'Revision progression is missing the three-attempt/two-day threshold';
  end if;
  if position('interval ''1 day''' in lower(v_progress_definition)) = 0 then
    raise exception 'Revision progression is missing its daily decrement cooldown';
  end if;
  if position('join public.lesson_quiz_attempts' in lower(v_progress_definition)) = 0
     or position('lqa.status = ''completed''' in lower(v_progress_definition)) = 0 then
    raise exception 'Spaced revision evidence is not restricted to completed, owned quiz attempts';
  end if;
  if position('question_count = expected_question_count' in lower(v_progress_definition)) = 0 then
    raise exception 'Spaced revision evidence does not require complete question coverage';
  end if;
  if position('ce.data#>>''{metadata,aggregateonly}''' in lower(v_progress_definition)) = 0 then
    raise exception 'Aggregate quiz events are not excluded from per-question evidence';
  end if;
  if position('greatest(priority - 1, 1)' in lower(v_progress_definition)) = 0 then
    raise exception 'Revision priority does not decrease gradually';
  end if;

  select pg_get_constraintdef(oid) into v_source_check
  from pg_constraint
  where conrelid = 'public.revision_queue'::regclass
    and conname = 'revision_queue_source_check';
  if v_source_check is null or position('lesson_quiz' in lower(v_source_check)) = 0 then
    raise exception 'Revision queue source constraint does not allow lesson_quiz';
  end if;
end $$;
rollback;
