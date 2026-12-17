-- Verified retrieval progress for the revision queue.
-- The quiz completion function remains the sole caller of the private helper.
-- Keep the per-topic evidence scan bounded as learners accumulate events.
create index if not exists cortex_events_verified_quiz_topic_attempt_idx
  on public.cortex_events(
    user_id,
    (data->>'subjectId'),
    (data->>'topicId'),
    (data->>'attemptId'),
    created_at desc
  )
  where type = 'question_attempted' and source = 'lesson_quiz';

-- Idempotent ledger for verified spaced-retrieval progress.
-- Only server-authored lesson_quiz question events are eligible.
create table if not exists public.revision_queue_retrieval_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  topic text not null,
  attempt_id uuid not null references public.lesson_quiz_attempts(id) on delete cascade,
  applied_at timestamptz not null,
  primary key (user_id, subject, topic, attempt_id)
);
create index if not exists revision_queue_retrieval_progress_recent_idx
  on public.revision_queue_retrieval_progress(user_id, subject, topic, applied_at desc);
alter table public.revision_queue_retrieval_progress enable row level security;
revoke all on public.revision_queue_retrieval_progress from public, anon, authenticated;

create or replace function public.apply_verified_spaced_revision_progress(
  p_user_id uuid,
  p_subject text,
  p_topic text,
  p_attempt_id uuid,
  p_expected_question_count integer
) returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  v_attempt_count integer := 0;
  v_first_at timestamptz;
  v_last_at timestamptz;
  v_current_at timestamptz;
  v_current_questions integer := 0;
  v_current_all_correct boolean := false;
  v_last_applied_at timestamptz;
  v_queue_id uuid;
  v_rows integer;
begin
  if p_user_id is null or nullif(trim(p_subject), '') is null
     or nullif(trim(p_topic), '') is null or p_attempt_id is null
     or p_expected_question_count is null or p_expected_question_count < 1 then
    return false;
  end if;

  -- One observation per distinct server-issued quiz attempt. Every question
  -- in an attempt must be correct; a mixed or failed attempt cannot reduce
  -- revision priority.
  with attempt_evidence as (
    select
      lqa.id::text as attempt_id,
      max(ce.created_at) as observed_at,
      count(*)::integer as question_count,
      jsonb_array_length(lqa.questions)::integer as expected_question_count,
      bool_and(ce.data#>>'{metadata,correct}' = 'true') as all_correct
    from public.cortex_events ce
    join public.lesson_quiz_attempts lqa
      on lqa.id::text = ce.data->>'attemptId'
     and lqa.user_id = p_user_id
     and lqa.status = 'completed'
    where ce.user_id = p_user_id
      and ce.type = 'question_attempted'
      and ce.source = 'lesson_quiz'
      and ce.data->>'subjectId' = trim(p_subject)
      and ce.data->>'topicId' = trim(p_topic)
      and ce.data->>'source' = 'lesson_quiz'
      and ce.data#>>'{metadata,aggregateOnly}' is distinct from 'true'
      and ce.data#>>'{metadata,correct}' in ('true', 'false')
    group by lqa.id, lqa.questions
  )
  select
    count(*) filter (where all_correct and question_count = expected_question_count)::integer,
    min(observed_at) filter (where all_correct and question_count = expected_question_count),
    max(observed_at) filter (where all_correct and question_count = expected_question_count),
    max(question_count) filter (where attempt_id = p_attempt_id::text),
    coalesce(bool_or(attempt_id = p_attempt_id::text
      and all_correct and question_count = expected_question_count), false),
    max(observed_at) filter (where attempt_id = p_attempt_id::text
      and all_correct and question_count = expected_question_count)
  into v_attempt_count, v_first_at, v_last_at, v_current_questions, v_current_all_correct, v_current_at
  from attempt_evidence;

  if not v_current_all_correct
     or v_current_questions <> p_expected_question_count
     or v_attempt_count < 3
     or v_first_at is null
     or v_last_at is null
     or v_current_at is distinct from v_last_at
     or v_last_at < v_first_at + interval '2 days' then
    return false;
  end if;

  -- The queue row is locked per learner/topic before applying a decrement.
  select id into v_queue_id
  from public.revision_queue
  where user_id = p_user_id
    and subject = trim(p_subject)
    and topic = trim(p_topic)
  for update;
  if not found then return false; end if;

  select max(applied_at) into v_last_applied_at
  from public.revision_queue_retrieval_progress
  where user_id = p_user_id
    and subject = trim(p_subject)
    and topic = trim(p_topic);

  -- At most one priority step per day. An early same-day quiz is not consumed,
  -- so a later spaced attempt can still provide the next step.
  if v_last_applied_at is not null
     and v_current_at < v_last_applied_at + interval '1 day' then
    return false;
  end if;

  insert into public.revision_queue_retrieval_progress(
    user_id, subject, topic, attempt_id, applied_at
  ) values (
    p_user_id, trim(p_subject), trim(p_topic), p_attempt_id, v_current_at
  )
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if;

  update public.revision_queue
  set priority = greatest(priority - 1, 1),
      last_seen = v_current_at
  where id = v_queue_id and user_id = p_user_id;

  return found;
end;
$function$;

revoke all on function public.apply_verified_spaced_revision_progress(uuid,text,text,uuid,integer)
  from public, anon, authenticated;

-- Server-verified lesson quiz results may seed the revision queue.
-- Only a uniquely mapped verified curriculum topic and a score below 50%
-- qualify. The write is in the same transaction as quiz completion.
alter table public.revision_queue
  drop constraint if exists revision_queue_source_check;
alter table public.revision_queue
  add constraint revision_queue_source_check
  check (source in ('exam', 'cortex', 'manual', 'paper_learning', 'syllabus_selfcheck', 'lesson_quiz'));

-- Restore the verified syllabus-to-topic projection in the atomic quiz
-- completion transaction. The 2026-11-14 completion migration superseded the
-- earlier topic-projection implementation; this migration brings it back.
create or replace function public.complete_lesson_quiz_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.lesson_quiz_attempts%rowtype;
  v_lesson public.learn_lessons%rowtype;
  v_subject_name text;
  v_correct_count integer;
  v_question_count integer;
  v_score numeric(5,2);
  v_reviewed jsonb;
  v_mastery jsonb := null;
  v_curriculum_tracked boolean := false;
  v_reason text;
  v_result jsonb;
  v_event jsonb;
  v_syllabus_id text;
  v_curriculum_subject text;
  v_topic_label text;
  v_topic_key text;
  v_topic_matches integer := 0;
  v_question record;
  v_question_event jsonb;
  v_question_event_id text;
  v_question_correct boolean;
begin
  if v_user_id is null then raise exception 'Unauthorized'; end if;

  select * into v_attempt
  from public.lesson_quiz_attempts
  where id = p_attempt_id and user_id = v_user_id
  for update;
  if not found then raise exception 'Quiz attempt not found'; end if;

  if v_attempt.status = 'completed' then return v_attempt.result; end if;
  if v_attempt.status <> 'processing' or v_attempt.answers is null then
    raise exception 'Quiz attempt must be claimed before completion';
  end if;

  v_question_count := jsonb_array_length(v_attempt.questions);
  if v_question_count < 1 or v_question_count > 50
     or cardinality(v_attempt.answers) <> v_question_count then
    raise exception 'Invalid stored quiz or answer count';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_attempt.questions) q
    where jsonb_typeof(q) <> 'object'
       or jsonb_typeof(q->'options') <> 'array'
       or jsonb_array_length(q->'options') <> 4
       or coalesce((q->>'correctIndex')::integer, -1) not between 0 and 3
  ) then raise exception 'Stored quiz contains invalid answer keys'; end if;

  if exists (select 1 from unnest(v_attempt.answers) a where a not between 0 and 3) then
    raise exception 'Invalid answer selections';
  end if;

  select count(*)::integer into v_correct_count
  from jsonb_array_elements(v_attempt.questions) with ordinality q
  where v_attempt.answers[q.ordinality::integer] = (q.value->>'correctIndex')::integer;
  v_score := round((v_correct_count::numeric / v_question_count::numeric) * 100, 2);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.value->'id',
    'correctIndex', (q.value->>'correctIndex')::integer,
    'explanation', q.value->'explanation',
    'selectedIndex', v_attempt.answers[q.ordinality::integer],
    'correct', v_attempt.answers[q.ordinality::integer] = (q.value->>'correctIndex')::integer
  ) order by q.ordinality), '[]'::jsonb)
  into v_reviewed
  from jsonb_array_elements(v_attempt.questions) with ordinality q;

  select * into v_lesson from public.learn_lessons
  where id = v_attempt.lesson_id and user_id = v_user_id;
  if not found then raise exception 'Lesson not found or not owned by learner'; end if;

  select name into v_subject_name from public.subjects
  where id = v_lesson.subject_id and user_id = v_user_id;
  if v_subject_name is null then raise exception 'Lesson subject not found or not owned by learner'; end if;

  if v_lesson.curriculum_version_id is not null
     and coalesce(cardinality(v_lesson.curriculum_objective_keys), 0) > 0 then
    v_mastery := public.record_curriculum_assessment_result_idempotent(
      v_user_id, v_lesson.curriculum_version_id, v_lesson.curriculum_objective_keys,
      v_score, v_correct_count, v_question_count, v_lesson.id, v_attempt.id::text,
      jsonb_build_object('source','lesson_quiz','attemptId',v_attempt.id::text,'submittedAt',now())
    );
    v_curriculum_tracked := true;
  else
    v_reason := 'CURRICULUM_UNVERIFIED';
  end if;

  -- Resolve exact verified syllabus identity; never infer a curriculum mapping.
  select cv.syllabus_id, cv.subject_id into v_syllabus_id, v_curriculum_subject
  from public.curriculum_versions cv
  where cv.id = v_lesson.curriculum_version_id and cv.status = 'verified';

  -- Topic mastery is only updated for one unique, verified mapping in that version.
  if v_syllabus_id is not null and v_curriculum_subject is not null then
    select count(*)::integer, min(ck.title), min(ck.knowledge_key)
      into v_topic_matches, v_topic_label, v_topic_key
    from public.curriculum_knowledge ck
    where ck.curriculum_version_id = v_lesson.curriculum_version_id
      and ck.kind = 'topic'
      and ck.status = 'verified'
      and ck.provenance->>'mappingStatus' = 'verified'
      and (
        lower(trim(ck.title)) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
        or lower(trim(ck.knowledge_key)) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
        or lower(trim(coalesce(ck.topic_key,''))) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
      );
    if v_topic_matches <> 1 then
      v_topic_label := null;
      v_topic_key := null;
    end if;
  end if;

  v_result := jsonb_build_object(
    'attemptId', v_attempt.id,
    'score', v_score,
    'correctCount', v_correct_count,
    'questionCount', v_question_count,
    'questions', v_reviewed,
    'curriculumTracked', v_curriculum_tracked,
    'mastery', v_mastery,
    'topicMapped', v_topic_key is not null
  );
  if v_reason is not null then v_result := v_result || jsonb_build_object('reason',v_reason); end if;

  v_event := jsonb_build_object(
    'eventId', 'lesson_quiz_' || v_attempt.id::text,
    'userId', v_user_id,
    'kind', 'quiz_completed',
    'occurredAt', now(),
    'source', 'lesson_quiz',
    'sourceEventId', v_attempt.id::text,
    'subjectId', coalesce(v_curriculum_subject, v_subject_name),
    'syllabusId', v_syllabus_id,
    'curriculumTopicKey', v_topic_key,
    'topicId', coalesce(v_topic_label, nullif(trim(coalesce(v_lesson.topic,'')),'')),
    'entityId', v_lesson.id::text,
    'attemptId', v_attempt.id::text,
    'metadata', jsonb_build_object(
      'score', v_score,
      'correctCount', v_correct_count,
      'questionCount', v_question_count,
      'curriculumTracked', v_curriculum_tracked,
      'aggregateOnly', true
    )
  );
  perform public.insert_canonical_cortex_event(v_user_id, v_event);

  -- Persist and project each verified question answer inside this transaction.
  -- The completion summary is analytics-only, so it cannot double-count the
  -- individual question observations. Stable per-question IDs make replay safe.
  for v_question in
    select value, ordinality
    from jsonb_array_elements(v_attempt.questions) with ordinality
  loop
    v_question_correct := v_attempt.answers[v_question.ordinality::integer]
      = (v_question.value->>'correctIndex')::integer;
    v_question_event_id := 'lesson_quiz_' || v_attempt.id::text || '_q_' || v_question.ordinality::text;
    v_question_event := jsonb_build_object(
      'eventId', v_question_event_id,
      'userId', v_user_id,
      'kind', 'question_attempted',
      'occurredAt', now(),
      'source', 'lesson_quiz',
      'sourceEventId', v_question_event_id,
      'subjectId', coalesce(v_curriculum_subject, v_subject_name),
      'syllabusId', v_syllabus_id,
      'curriculumTopicKey', v_topic_key,
      'topicId', coalesce(v_topic_label, nullif(trim(coalesce(v_lesson.topic,'')),'')),
      'entityId', v_lesson.id::text,
      'attemptId', v_attempt.id::text,
      'metadata', jsonb_build_object(
        'correct', v_question_correct,
        'evidenceScore', case when v_question_correct then 100 else 0 end,
        'questionIndex', v_question.ordinality,
        'questionId', v_question.value->'id',
        'aggregateOnly', false
      )
    );
    perform public.insert_canonical_cortex_event(v_user_id, v_question_event);

    if v_topic_key is not null then
      perform public.project_canonical_learning_observation(
        v_user_id,
        v_question_event_id,
        v_curriculum_subject,
        v_topic_label,
        v_syllabus_id,
        v_topic_key,
        case when v_question_correct then 100 else 0 end,
        v_question_correct,
        null,
        null,
        now()
      );
    end if;
  end loop;

  -- A server-graded quiz below 50% on one uniquely mapped, verified
  -- curriculum topic becomes a revision item. The unique attempt lock and
  -- completed-status early return make this enqueue happen once per attempt.
  if v_topic_key is not null and v_topic_label is not null and v_score < 50 then
    insert into public.revision_queue(user_id, topic, subject, priority, source, last_seen, created_at)
    values (v_user_id, v_topic_label, v_curriculum_subject, 1, 'lesson_quiz', now(), now())
    on conflict on constraint revision_queue_user_topic_subject_unique
    do update set
      priority = revision_queue.priority + 1,
      last_seen = now();
  end if;

  -- Reduce revision pressure only after three fully correct, distinct quiz
  -- attempts span at least two days. The helper also enforces a one-day
  -- cooldown between reductions for this learner/topic.
  if v_topic_key is not null and v_topic_label is not null then
    perform public.apply_verified_spaced_revision_progress(
      v_user_id, v_curriculum_subject, v_topic_label, v_attempt.id, v_question_count
    );
  end if;

  update public.lesson_quiz_attempts
  set status = 'completed', result = v_result,
      completed_at = coalesce(completed_at, now())
  where id = v_attempt.id and user_id = v_user_id;
  return v_result;
end;
$function$;

revoke all on function public.complete_lesson_quiz_attempt(uuid) from public, anon;
grant execute on function public.complete_lesson_quiz_attempt(uuid) to authenticated;
