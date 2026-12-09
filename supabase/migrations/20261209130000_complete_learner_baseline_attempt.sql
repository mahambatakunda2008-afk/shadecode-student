-- Grade a baseline against its immutable server-owned item snapshot and
-- project only exact verified topic evidence, atomically with attempt completion.
create or replace function public.complete_learner_baseline_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.learner_baseline_attempts%rowtype;
  v_subject_name text;
  v_item jsonb;
  v_response jsonb;
  v_item_id text;
  v_topic text;
  v_knowledge_key text;
  v_correct boolean;
  v_correct_count integer := 0;
  v_question_count integer;
  v_reviewed jsonb := '[]'::jsonb;
  v_topic_rows jsonb := '[]'::jsonb;
  v_result jsonb;
  v_score numeric(5,2);
  v_topic_count integer;
  v_topic_correct integer;
  v_topic_score numeric(5,2);
  v_topic record;
  v_event_id text;
begin
  if v_user_id is null then raise exception 'Unauthorized'; end if;

  select * into v_attempt
  from public.learner_baseline_attempts
  where id = p_attempt_id and user_id = v_user_id
  for update;
  if not found then raise exception 'Baseline attempt not found'; end if;
  if v_attempt.status = 'completed' then return v_attempt.result; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'Baseline attempt is not completable'; end if;

  v_question_count := jsonb_array_length(v_attempt.item_set);
  if v_question_count < 8 or v_question_count > 40
     or (select count(*) from jsonb_object_keys(v_attempt.responses)) <> v_question_count then
    raise exception 'Every baseline question must have a saved response before completion';
  end if;

  select name into v_subject_name
  from public.subjects
  where id = v_attempt.subject_id and user_id = v_user_id;
  if v_subject_name is null then raise exception 'Baseline subject not found'; end if;

  for v_item in select value from jsonb_array_elements(v_attempt.item_set)
  loop
    v_item_id := v_item->>'id';
    v_topic := v_item->>'topic';
    v_knowledge_key := v_item->>'knowledgeKey';
    v_response := v_attempt.responses->v_item_id;

    if nullif(trim(v_item_id),'') is null
       or nullif(trim(v_topic),'') is null
       or nullif(trim(v_knowledge_key),'') is null
       or coalesce(jsonb_typeof(v_item->'options') <> 'array', true)
       or jsonb_array_length(v_item->'options') <> 4
       or coalesce((v_item->>'correctIndex')::integer,-1) not between 0 and 3
       or coalesce(jsonb_typeof(v_response) <> 'object', true)
       or case
         when jsonb_typeof(v_response->'selectedIndex') = 'number'
           then (v_response->>'selectedIndex')::numeric not in (0,1,2,3)
         else true
       end then
      raise exception 'Baseline item or saved response is invalid';
    end if;

    if (select count(*) from jsonb_array_elements(v_attempt.item_set) q where q->>'id' = v_item_id) <> 1 then
      raise exception 'Baseline item identifiers must be unique';
    end if;

    if (select count(*) from public.curriculum_knowledge ck
        where ck.curriculum_version_id = v_attempt.curriculum_version_id
          and ck.kind = 'topic'
          and ck.knowledge_key = v_knowledge_key
          and ck.title = v_topic
          and ck.status = 'verified'
          and ck.provenance->>'mappingStatus' = 'verified'
          and ck.provenance->>'authority' = 'Cambridge International') <> 1 then
      raise exception 'Baseline item no longer has an exact verified curriculum mapping';
    end if;

    v_correct := (v_response->>'selectedIndex')::integer = (v_item->>'correctIndex')::integer;
    if v_correct then v_correct_count := v_correct_count + 1; end if;

    v_reviewed := v_reviewed || jsonb_build_array(jsonb_build_object(
      'id', v_item_id,
      'question', v_item->'question',
      'options', v_item->'options',
      'selectedIndex', (v_response->>'selectedIndex')::integer,
      'correctIndex', (v_item->>'correctIndex')::integer,
      'correct', v_correct,
      'explanation', v_item->'explanation',
      'topic', v_topic,
      'knowledgeKey', v_knowledge_key
    ));
  end loop;

  v_score := round(v_correct_count::numeric / v_question_count::numeric * 100, 2);

  for v_topic in
    select
      item->>'topic' as topic,
      item->>'knowledgeKey' as knowledge_key,
      count(*)::integer as question_count,
      sum(case when (response.value->>'selectedIndex')::integer = (item->>'correctIndex')::integer then 1 else 0 end)::integer as correct_count
    from jsonb_array_elements(v_attempt.item_set) item
    join lateral jsonb_each(v_attempt.responses) response(key,value)
      on response.key = item->>'id'
    group by item->>'topic', item->>'knowledgeKey'
  loop
    v_topic_count := v_topic.question_count;
    v_topic_correct := v_topic.correct_count;
    v_topic_score := round(v_topic_correct::numeric / v_topic_count::numeric * 100, 2);

    perform public.project_exam_topic_mastery(
      v_user_id,
      v_attempt.id::text,
      v_subject_name,
      v_topic.topic,
      v_topic_score,
      now(),
      v_attempt.syllabus_id,
      v_topic.knowledge_key
    );

    v_topic_rows := v_topic_rows || jsonb_build_array(jsonb_build_object(
      'topic', v_topic.topic,
      'knowledgeKey', v_topic.knowledge_key,
      'questionCount', v_topic_count,
      'correctCount', v_topic_correct,
      'score', v_topic_score,
      'evidenceScope', 'baseline_topic_snapshot'
    ));
  end loop;

  v_result := jsonb_build_object(
    'attemptId', v_attempt.id,
    'score', v_score,
    'correctCount', v_correct_count,
    'questionCount', v_question_count,
    'questions', v_reviewed,
    'topics', v_topic_rows,
    'evidenceScope', 'bounded_baseline_snapshot',
    'wholeSubjectMastery', false,
    'completedAt', now()
  );

  perform public.insert_canonical_cortex_event(v_user_id, jsonb_build_object(
    'eventId', 'baseline_completed_' || v_attempt.id::text,
    'userId', v_user_id,
    'kind', 'baseline_assessment_completed',
    'occurredAt', now(),
    'source', 'learner_baseline',
    'sourceEventId', v_attempt.id::text,
    'subjectId', v_subject_name,
    'syllabusId', v_attempt.syllabus_id,
    'attemptId', v_attempt.id::text,
    'metadata', jsonb_build_object(
      'score', v_score,
      'correctCount', v_correct_count,
      'questionCount', v_question_count,
      'topicCount', jsonb_array_length(v_topic_rows),
      'evidenceScope', 'bounded_baseline_snapshot'
    )
  ));

  for v_item in select value from jsonb_array_elements(v_attempt.item_set)
  loop
    v_item_id := v_item->>'id';
    v_response := v_attempt.responses->v_item_id;
    v_correct := (v_response->>'selectedIndex')::integer = (v_item->>'correctIndex')::integer;
    v_event_id := 'baseline_' || v_attempt.id::text || '_q_' || v_item_id;
    perform public.insert_canonical_cortex_event(v_user_id, jsonb_build_object(
      'eventId', v_event_id,
      'userId', v_user_id,
      'kind', 'question_attempted',
      'occurredAt', now(),
      'source', 'learner_baseline',
      'sourceEventId', v_event_id,
      'subjectId', v_subject_name,
      'syllabusId', v_attempt.syllabus_id,
      'curriculumTopicKey', v_item->>'knowledgeKey',
      'topicId', v_item->>'topic',
      'attemptId', v_attempt.id::text,
      'metadata', jsonb_build_object(
        'correct', v_correct,
        'evidenceScore', case when v_correct then 100 else 0 end,
        'questionId', v_item_id,
        'evidenceScope', 'bounded_baseline_snapshot'
      )
    ));
  end loop;

  update public.learner_baseline_attempts
  set status = 'completed',
      result = v_result,
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where id = v_attempt.id and user_id = v_user_id;

  return v_result;
end;
$$;

revoke all on function public.complete_learner_baseline_attempt(uuid) from public, anon;
grant execute on function public.complete_learner_baseline_attempt(uuid) to authenticated;
 then (v_response->>'selectedIndex')::integer not between 0 and 3 else true end then
      raise exception 'Baseline item or saved response is invalid';
    end if;

    if (select count(*) from jsonb_array_elements(v_attempt.item_set) q where q->>'id' = v_item_id) <> 1 then
      raise exception 'Baseline item identifiers must be unique';
    end if;

    if (select count(*) from public.curriculum_knowledge ck
        where ck.curriculum_version_id = v_attempt.curriculum_version_id
          and ck.kind = 'topic'
          and ck.knowledge_key = v_knowledge_key
          and ck.title = v_topic
          and ck.status = 'verified'
          and ck.provenance->>'mappingStatus' = 'verified'
          and ck.provenance->>'authority' = 'Cambridge International') <> 1 then
      raise exception 'Baseline item no longer has an exact verified curriculum mapping';
    end if;

    v_correct := (v_response->>'selectedIndex')::integer = (v_item->>'correctIndex')::integer;
    if v_correct then v_correct_count := v_correct_count + 1; end if;

    v_reviewed := v_reviewed || jsonb_build_array(jsonb_build_object(
      'id', v_item_id,
      'question', v_item->'question',
      'options', v_item->'options',
      'selectedIndex', (v_response->>'selectedIndex')::integer,
      'correctIndex', (v_item->>'correctIndex')::integer,
      'correct', v_correct,
      'explanation', v_item->'explanation',
      'topic', v_topic,
      'knowledgeKey', v_knowledge_key
    ));
  end loop;

  v_score := round(v_correct_count::numeric / v_question_count::numeric * 100, 2);

  for v_topic in
    select
      item->>'topic' as topic,
      item->>'knowledgeKey' as knowledge_key,
      count(*)::integer as question_count,
      sum(case when (response.value->>'selectedIndex')::integer = (item->>'correctIndex')::integer then 1 else 0 end)::integer as correct_count
    from jsonb_array_elements(v_attempt.item_set) item
    join lateral jsonb_each(v_attempt.responses) response(key,value)
      on response.key = item->>'id'
    group by item->>'topic', item->>'knowledgeKey'
  loop
    v_topic_count := v_topic.question_count;
    v_topic_correct := v_topic.correct_count;
    v_topic_score := round(v_topic_correct::numeric / v_topic_count::numeric * 100, 2);

    perform public.project_exam_topic_mastery(
      v_user_id,
      v_attempt.id::text,
      v_subject_name,
      v_topic.topic,
      v_topic_score,
      now(),
      v_attempt.syllabus_id,
      v_topic.knowledge_key
    );

    v_topic_rows := v_topic_rows || jsonb_build_array(jsonb_build_object(
      'topic', v_topic.topic,
      'knowledgeKey', v_topic.knowledge_key,
      'questionCount', v_topic_count,
      'correctCount', v_topic_correct,
      'score', v_topic_score,
      'evidenceScope', 'baseline_topic_snapshot'
    ));
  end loop;

  v_result := jsonb_build_object(
    'attemptId', v_attempt.id,
    'score', v_score,
    'correctCount', v_correct_count,
    'questionCount', v_question_count,
    'questions', v_reviewed,
    'topics', v_topic_rows,
    'evidenceScope', 'bounded_baseline_snapshot',
    'wholeSubjectMastery', false,
    'completedAt', now()
  );

  perform public.insert_canonical_cortex_event(v_user_id, jsonb_build_object(
    'eventId', 'baseline_completed_' || v_attempt.id::text,
    'userId', v_user_id,
    'kind', 'baseline_assessment_completed',
    'occurredAt', now(),
    'source', 'learner_baseline',
    'sourceEventId', v_attempt.id::text,
    'subjectId', v_subject_name,
    'syllabusId', v_attempt.syllabus_id,
    'attemptId', v_attempt.id::text,
    'metadata', jsonb_build_object(
      'score', v_score,
      'correctCount', v_correct_count,
      'questionCount', v_question_count,
      'topicCount', jsonb_array_length(v_topic_rows),
      'evidenceScope', 'bounded_baseline_snapshot'
    )
  ));

  for v_item in select value from jsonb_array_elements(v_attempt.item_set)
  loop
    v_item_id := v_item->>'id';
    v_response := v_attempt.responses->v_item_id;
    v_correct := (v_response->>'selectedIndex')::integer = (v_item->>'correctIndex')::integer;
    v_event_id := 'baseline_' || v_attempt.id::text || '_q_' || v_item_id;
    perform public.insert_canonical_cortex_event(v_user_id, jsonb_build_object(
      'eventId', v_event_id,
      'userId', v_user_id,
      'kind', 'question_attempted',
      'occurredAt', now(),
      'source', 'learner_baseline',
      'sourceEventId', v_event_id,
      'subjectId', v_subject_name,
      'syllabusId', v_attempt.syllabus_id,
      'curriculumTopicKey', v_item->>'knowledgeKey',
      'topicId', v_item->>'topic',
      'attemptId', v_attempt.id::text,
      'metadata', jsonb_build_object(
        'correct', v_correct,
        'evidenceScore', case when v_correct then 100 else 0 end,
        'questionId', v_item_id,
        'evidenceScope', 'bounded_baseline_snapshot'
      )
    ));
  end loop;

  update public.learner_baseline_attempts
  set status = 'completed',
      result = v_result,
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where id = v_attempt.id and user_id = v_user_id;

  return v_result;
end;
$$;

revoke all on function public.complete_learner_baseline_attempt(uuid) from public, anon;
grant execute on function public.complete_learner_baseline_attempt(uuid) to authenticated;
