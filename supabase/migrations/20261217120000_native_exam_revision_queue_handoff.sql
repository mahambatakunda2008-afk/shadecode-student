-- Atomically enqueue confidently measured weak exam topics for spaced revision.
-- Topic scores are already restricted to marking evidence with confidence >= 0.75.
-- The 50% threshold matches native-exam-sim's existing weak-answer classification.
-- This write stays inside the service-only completion transaction and is idempotent
-- because duplicate attempt IDs return before reaching this block.
create or replace function public.complete_native_exam_attempt(
  p_user_id uuid,p_paper_id uuid,p_attempt_id text,p_answers_hash text,p_report jsonb,p_topic_scores jsonb,
  p_subject text,p_score numeric,p_max_score numeric,p_percentage numeric,p_time_taken integer,p_event_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_inserted uuid;
  v_existing public.native_exam_attempts%rowtype;
  v_topic jsonb;
  v_grade text;
  v_paper public.native_exam_papers%rowtype;
begin
  if p_user_id is null or p_paper_id is null or nullif(trim(p_attempt_id),'') is null
     or p_answers_hash is null or p_answers_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_report)<>'object'
     or jsonb_typeof(p_topic_scores)<>'array' or p_subject is null or trim(p_subject)=''
     or p_score is null or p_max_score is null or p_max_score<=0 or p_score<0 or p_score>p_max_score
     or p_percentage is null or p_percentage<0 or p_percentage>100
     or p_time_taken is null or p_time_taken<0 or p_event_id is null then
    raise exception 'Invalid native exam completion payload';
  end if;
  select * into v_paper from public.native_exam_papers where id=p_paper_id and user_id=p_user_id and expires_at>now() for update;
  if not found then raise exception 'Exam paper not found or expired'; end if;
  insert into public.native_exam_attempts(user_id,paper_id,attempt_id,answers_hash,report,score,max_score,percentage,topic_scores,time_taken)
  values(p_user_id,p_paper_id,trim(p_attempt_id),p_answers_hash,p_report,p_score,p_max_score,p_percentage,p_topic_scores,p_time_taken)
  on conflict(user_id,attempt_id) do nothing returning id into v_inserted;
  if v_inserted is null then
    select * into v_existing from public.native_exam_attempts where user_id=p_user_id and attempt_id=trim(p_attempt_id);
    if v_existing.answers_hash<>p_answers_hash or v_existing.paper_id<>p_paper_id then raise exception 'Attempt ID was already used for a different submission'; end if;
    return jsonb_build_object('recorded',false,'report',v_existing.report,'percentage',v_existing.percentage);
  end if;
  v_grade := case when p_percentage>=90 then 'A*' when p_percentage>=80 then 'A' when p_percentage>=70 then 'B'
    when p_percentage>=60 then 'C' when p_percentage>=50 then 'D' when p_percentage>=40 then 'E' else 'U' end;
  perform public.record_exam_score(p_user_id,jsonb_build_object(
    'examId',p_paper_id::text,'submissionIdentity','attempt:'||trim(p_attempt_id),'subject',p_subject,
    'score',p_score,'totalMarks',p_max_score,'percentage',p_percentage,'grade',v_grade,
    'weakAreas',coalesce(p_report->'weakTopics','[]'::jsonb),'strongAreas',coalesce(p_report->'strongTopics','[]'::jsonb),'date',now()
  ));
  for v_topic in select value from jsonb_array_elements(p_topic_scores) loop
    if jsonb_typeof(v_topic)<>'object' or nullif(v_topic->>'topic','') is null
       or (v_topic->>'percentage') is null or (v_topic->>'percentage')::numeric not between 0 and 100 then
      raise exception 'Invalid topic evidence';
    end if;
    perform public.project_exam_topic_mastery(p_user_id,trim(p_attempt_id),lower(trim(p_subject)),trim(v_topic->>'topic'),
      (v_topic->>'percentage')::numeric,now());
  end loop;

  -- Queue only named topics with sufficiently reliable topic-level evidence.
  -- Do not use report.weakTopics here: those are improvement descriptions, not topic names.
  insert into public.revision_queue(user_id,topic,subject,priority,source,last_seen,created_at)
  select p_user_id,trim(evidence.value->>'topic'),trim(p_subject),1,'exam',now(),now()
  from jsonb_array_elements(p_topic_scores) as evidence(value)
  where (evidence.value->>'percentage')::numeric < 50
    and nullif(trim(evidence.value->>'topic'),'') is not null
  on conflict on constraint revision_queue_user_topic_subject_unique
  do update set
    priority = public.revision_queue.priority + 1,
    last_seen = now();

  perform public.record_exam_completion_analytics(p_user_id,p_event_id,trim(p_attempt_id),p_subject,p_percentage,p_time_taken,
    jsonb_build_object('examId',p_paper_id,'generationMode',v_paper.generation_mode,'score',p_score,'maxScore',p_max_score,
      'topicCount',jsonb_array_length(p_topic_scores),'provenance','server_stored_native_paper'));
  update public.native_exam_papers set completed_at=coalesce(completed_at,now()) where id=p_paper_id and user_id=p_user_id;
  return jsonb_build_object('recorded',true,'report',p_report,'percentage',p_percentage);
end;
$$;

revoke all on function public.complete_native_exam_attempt(uuid,uuid,text,text,jsonb,jsonb,text,numeric,numeric,numeric,integer,uuid) from public,anon,authenticated;
grant execute on function public.complete_native_exam_attempt(uuid,uuid,text,text,jsonb,jsonb,text,numeric,numeric,numeric,integer,uuid) to service_role;
