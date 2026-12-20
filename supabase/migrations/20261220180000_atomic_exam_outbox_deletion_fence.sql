-- Atomically process exam-completion side effects and fence account deletion.
-- This migration is intentionally additive. Apply only after the worker changes ship together.

create table if not exists public.account_deletion_lifecycle (
  user_id uuid primary key,
  state text not null check (state in ('frozen')),
  frozen_at timestamptz not null default now(),
  request_id uuid,
  reason text not null default 'account_deletion'
);

alter table public.account_deletion_lifecycle enable row level security;
revoke all on public.account_deletion_lifecycle from public, anon, authenticated;
grant all on public.account_deletion_lifecycle to service_role;

alter table public.exam_completion_outbox
  drop constraint if exists exam_completion_outbox_status_check;
alter table public.exam_completion_outbox
  add constraint exam_completion_outbox_status_check
  check (status in ('pending','processing','completed','cancelled'));

drop index if exists public.exam_completion_outbox_pending_idx;
create index exam_completion_outbox_pending_idx
  on public.exam_completion_outbox(next_attempt_at,created_at)
  where status in ('pending','processing');

-- Preserve the older five-argument overload, but make it obey the same
-- per-account deletion fence. It remains a legacy ledger-only operation.
create or replace function public.complete_exam_submission(
  p_user_id uuid,
  p_attempt_id text,
  p_payload_hash text,
  p_claim_token uuid,
  p_result jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $fn$
declare
  updated_count integer;
begin
  if p_result is null then
    raise exception 'Exam result is required';
  end if;
  if p_user_id is null or nullif(trim(p_attempt_id),'') is null then
    raise exception 'Exam submission identity is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 928374));

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=p_user_id and d.state='frozen'
  ) then
    return false;
  end if;

  update public.exam_submission_ledger
  set status='completed',
      result=p_result,
      completed_at=coalesce(completed_at,now()),
      updated_at=now()
  where user_id=p_user_id
    and attempt_id=trim(p_attempt_id)
    and payload_hash=p_payload_hash
    and lease_token=p_claim_token
    and status='processing';

  get diagnostics updated_count = row_count;
  return updated_count=1;
end;
$fn$;

create or replace function public.complete_exam_submission(
  p_user_id uuid,
  p_attempt_id text,
  p_payload_hash text,
  p_claim_token uuid,
  p_result jsonb,
  p_event jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $fn$
declare
  updated_count integer;
begin
  if p_result is null or p_event is null or jsonb_typeof(p_event) <> 'object' then
    raise exception 'Exam result and completion event are required';
  end if;

  if p_user_id is null or nullif(trim(p_attempt_id),'') is null then
    raise exception 'Exam submission identity is required';
  end if;

  -- Enqueue and deletion freeze use the same lock, so no new job can slip in
  -- after the account has entered the frozen state.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 928374));

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=p_user_id and d.state='frozen'
  ) then
    return false;
  end if;

  update public.exam_submission_ledger
  set status = 'completed',
      result = p_result,
      completed_at = coalesce(completed_at, now()),
      updated_at = now()
  where user_id = p_user_id
    and attempt_id = trim(p_attempt_id)
    and payload_hash = p_payload_hash
    and lease_token = p_claim_token
    and status = 'processing';

  get diagnostics updated_count = row_count;
  if updated_count <> 1 then
    return false;
  end if;

  insert into public.exam_completion_outbox(user_id,attempt_id,payload)
  values (p_user_id,trim(p_attempt_id),p_event)
  on conflict (user_id,attempt_id) do nothing;

  return true;
end;
$fn$;

create or replace function public.claim_exam_completion_outbox(p_limit integer default 10)
returns table(id uuid,user_id uuid,attempt_id text,payload jsonb,claim_token uuid,attempts integer)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $fn$
begin
  return query
  with candidates as (
    select o.id
    from public.exam_completion_outbox o
    where (
      (o.status = 'pending' and o.next_attempt_at <= now())
      or (o.status = 'processing' and o.updated_at < now() - interval '3 minutes')
    )
    and not exists (
      select 1 from public.account_deletion_lifecycle d
      where d.user_id = o.user_id and d.state = 'frozen'
    )
    order by o.created_at
    for update of o skip locked
    limit greatest(1,least(coalesce(p_limit,10),50))
  ), claimed as (
    update public.exam_completion_outbox o
    set status='processing',
        claim_token=gen_random_uuid(),
        attempts=o.attempts+1,
        updated_at=now()
    from candidates c
    where o.id=c.id
      and o.status in ('pending','processing')
    returning o.id,o.user_id,o.attempt_id,o.payload,o.claim_token,o.attempts
  )
  select * from claimed;
end;
$fn$;

create or replace function public.freeze_account_for_deletion(
  p_user_id uuid,
  p_request_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
begin
  if p_user_id is null then
    raise exception 'Account identity is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 928374));

  insert into public.account_deletion_lifecycle(user_id,state,request_id,frozen_at,reason)
  values(p_user_id,'frozen',p_request_id,now(),'account_deletion')
  on conflict(user_id) do update
    set state='frozen',
        request_id=coalesce(excluded.request_id,public.account_deletion_lifecycle.request_id),
        frozen_at=least(public.account_deletion_lifecycle.frozen_at,excluded.frozen_at),
        reason='account_deletion';

  update public.exam_completion_outbox
  set status='cancelled',
      last_error='Cancelled because account deletion was frozen',
      completed_at=null,
      updated_at=now()
  where user_id=p_user_id and status in ('pending','processing');

  return true;
end;
$fn$;

create or replace function public.process_exam_completion_outbox(
  p_id uuid,
  p_claim_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_job public.exam_completion_outbox%rowtype;
  v_payload jsonb;
  v_topic jsonb;
  v_event_id uuid;
  v_event_existing public.cortex_events%rowtype;
  v_observed_at timestamptz := now();
  v_subject text;
  v_topic_name text;
  v_percentage numeric;
  v_exam_id text;
  v_score numeric;
  v_max_score numeric;
  v_result_percentage numeric;
  v_time_taken integer;
  v_grade text;
  v_weak_areas jsonb;
  v_strong_areas jsonb;
  v_score_result jsonb;
  v_notification_key text;
  v_user_id uuid;
begin
  if p_id is null or p_claim_token is null then
    raise exception 'Outbox job and claim token are required';
  end if;

  -- Read the account key, then take the same transaction lock used by deletion.
  select o.user_id into v_user_id
  from public.exam_completion_outbox o
  where o.id=p_id;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 928374));

  select * into v_job
  from public.exam_completion_outbox o
  where o.id=p_id
  for update;

  if not found or v_job.status <> 'processing' or v_job.claim_token <> p_claim_token then
    return false;
  end if;

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_job.user_id and d.state='frozen'
  ) then
    update public.exam_completion_outbox
    set status='cancelled',last_error='Cancelled because account deletion is frozen',
        completed_at=null,updated_at=now()
    where id=p_id;
    return false;
  end if;

  v_payload := v_job.payload;
  if jsonb_typeof(v_payload) <> 'object'
    or nullif(v_payload->>'eventId','') is null
    or nullif(v_payload->>'examId','') is null
    or nullif(btrim(v_payload->>'subject'),'') is null
    or jsonb_typeof(v_payload->'topicScores') is distinct from 'array'
    or jsonb_typeof(coalesce(v_payload->'weakAreas','[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(v_payload->'strongAreas','[]'::jsonb)) <> 'array'
  then
    raise exception 'Outbox payload failed validation';
  end if;

  if jsonb_typeof(v_payload->'score') is distinct from 'number'
    or jsonb_typeof(v_payload->'maxScore') is distinct from 'number'
    or jsonb_typeof(v_payload->'percentage') is distinct from 'number'
    or jsonb_typeof(v_payload->'timeTaken') is distinct from 'number'
  then
    raise exception 'Outbox numeric values are missing or invalid';
  end if;

  v_event_id := (v_payload->>'eventId')::uuid;
  v_exam_id := v_payload->>'examId';
  v_subject := btrim(v_payload->>'subject');
  v_score := (v_payload->>'score')::numeric;
  v_max_score := (v_payload->>'maxScore')::numeric;
  v_result_percentage := (v_payload->>'percentage')::numeric;
  v_time_taken := greatest(0, floor((v_payload->>'timeTaken')::numeric)::integer);
  v_grade := coalesce(v_payload->>'grade','');
  v_weak_areas := coalesce(v_payload->'weakAreas','[]'::jsonb);
  v_strong_areas := coalesce(v_payload->'strongAreas','[]'::jsonb);

  if v_score is null or v_max_score is null or v_result_percentage is null
    or v_time_taken is null or v_max_score <= 0 or v_score < 0 or v_score > v_max_score
    or v_result_percentage < 0 or v_result_percentage > 100 or v_time_taken < 0
  then
    raise exception 'Outbox score values are invalid';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_payload->'topicScores') as entries(value)
    where jsonb_typeof(value) <> 'object'
      or nullif(btrim(value->>'topic'),'') is null
      or jsonb_typeof(value->'percentage') is distinct from 'number'
      or case
        when jsonb_typeof(value->'percentage') = 'number'
        then (value->>'percentage')::numeric < 0 or (value->>'percentage')::numeric > 100
        else false
      end
  ) then
    raise exception 'Exam topic mastery payload failed validation';
  end if;

  insert into public.cortex_events(id,user_id,type,source,data,created_at)
  values (
    v_event_id,v_job.user_id,'exam.completed','exam',
    jsonb_build_object(
      'subject',v_subject,'score',v_score,'maxScore',v_max_score,
      'percentage',round((v_score/v_max_score)*100)
    ),v_observed_at
  )
  on conflict(id) do nothing;

  select * into v_event_existing
  from public.cortex_events where id=v_event_id;
  if v_event_existing.user_id is distinct from v_job.user_id
    or v_event_existing.type is distinct from 'exam.completed'
    or v_event_existing.source is distinct from 'exam'
  then
    raise exception 'Cortex event identity conflicts with an existing event';
  end if;

  v_score_result := public.record_exam_score(
    v_job.user_id,
    jsonb_build_object(
      'examId',v_exam_id,
      'submissionIdentity','attempt:'||v_job.attempt_id,
      'subject',v_subject,
      'score',v_score,
      'totalMarks',v_max_score,
      'percentage',v_result_percentage,
      'grade',v_grade,
      'weakAreas',v_weak_areas,
      'strongAreas',v_strong_areas,
      'date',v_observed_at
    )
  );

  for v_topic in select value from jsonb_array_elements(v_payload->'topicScores')
  loop
    v_topic_name := normalize(regexp_replace(
      lower(normalize(btrim(v_topic->>'topic'),NFKC)),
      '[^[:alnum:]]+',' ','g'
    ),NFKC);
    v_topic_name := coalesce(nullif(left(btrim(regexp_replace(v_topic_name,'[[:space:]]+',' ','g')),180),''),left(btrim(v_topic->>'topic'),180));
    v_subject := left(btrim(regexp_replace(
      lower(normalize(btrim(v_payload->>'subject'),NFKC)),
      '[^[:alnum:]]+',' ','g'
    )),180);
    v_subject := coalesce(nullif(v_subject,''),left(btrim(v_payload->>'subject'),180));
    v_percentage := (v_topic->>'percentage')::numeric;

    perform public.project_exam_topic_mastery(
      v_job.user_id,
      v_job.attempt_id,
      v_subject,
      v_topic_name,
      v_percentage,
      v_observed_at,
      nullif(v_payload->>'syllabusId',''),
      nullif(v_topic->>'curriculumTopicKey','')
    );
  end loop;

  perform public.record_exam_completion_analytics(
    v_job.user_id,
    v_event_id,
    v_job.attempt_id,
    btrim(v_payload->>'subject'),
    v_result_percentage,
    v_time_taken,
    jsonb_build_object(
      'examId',v_exam_id,
      'difficulty',v_payload->'difficulty',
      'score',v_score,
      'maxScore',v_max_score,
      'grade',v_grade,
      'weakAreas',v_weak_areas,
      'strongAreas',v_strong_areas,
      'topicCount',jsonb_array_length(v_payload->'topicScores')
    )
  );

  perform public.invalidate_recommendation_cache(v_job.user_id,v_event_id);

  v_notification_key := left('exam-result:'||v_exam_id||':'||v_event_id::text,180);
  insert into public.app_notifications(
    user_id,type,priority,title,body,href,dedupe_key,metadata
  ) values (
    v_job.user_id,
    'exam_result',
    case when v_result_percentage < 50 then 'high' else 'normal' end,
    left('Your '||(v_payload->>'subject')||' result is ready',120),
    left(
      'You scored '||v_score::text||'/'||v_max_score::text||' ('||
      round(v_result_percentage)::text||'%). Review your result and use the feedback to guide your next study session.',
      1200
    ),
    '/past-papers',
    v_notification_key,
    jsonb_build_object('examId',v_exam_id,'percentage',round(v_result_percentage),'grade',v_grade)
  )
  on conflict(dedupe_key) do nothing;

  update public.exam_completion_outbox
  set status='completed',completed_at=now(),last_error=null,updated_at=now()
  where id=p_id and status='processing' and claim_token=p_claim_token;

  if not found then
    raise exception 'Outbox lease changed during atomic processing';
  end if;

  return true;
end;
$fn$;

create or replace function public.finish_exam_completion_outbox(
  p_id uuid,
  p_claim_token uuid,
  p_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_user_id uuid;
  v_updated integer;
begin
  select user_id into v_user_id
  from public.exam_completion_outbox
  where id=p_id;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 928374));

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_user_id and d.state='frozen'
  ) then
    update public.exam_completion_outbox
    set status='cancelled',last_error='Cancelled because account deletion is frozen',
        completed_at=null,updated_at=now()
    where id=p_id and claim_token=p_claim_token and status in ('pending','processing');
    return found;
  end if;

  -- Successful completion is reserved for process_exam_completion_outbox,
  -- which commits all learner side effects and the status transition together.
  if p_error is null then
    return false;
  end if;

  update public.exam_completion_outbox
  set status='pending',
      completed_at=null,
      last_error=left(p_error,1000),
      next_attempt_at=now() + make_interval(secs => least(3600, power(2,least(attempts,10))::integer * 15)),
      updated_at=now()
  where id=p_id and claim_token=p_claim_token and status='processing';

  get diagnostics v_updated = row_count;
  return v_updated=1;
end;
$fn$;

revoke all on function public.freeze_account_for_deletion(uuid,uuid) from public,anon,authenticated;
revoke all on function public.process_exam_completion_outbox(uuid,uuid) from public,anon,authenticated;
revoke all on function public.claim_exam_completion_outbox(integer) from public,anon,authenticated;
revoke all on function public.finish_exam_completion_outbox(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.freeze_account_for_deletion(uuid,uuid) to service_role;
grant execute on function public.process_exam_completion_outbox(uuid,uuid) to service_role;
grant execute on function public.claim_exam_completion_outbox(integer) to service_role;
grant execute on function public.finish_exam_completion_outbox(uuid,uuid,text) to service_role;

      or (value->>'percentage')::numeric < 0
      or (value->>'percentage')::numeric > 100
  ) then
    raise exception 'Exam topic mastery payload failed validation';
  end if;

  insert into public.cortex_events(id,user_id,type,source,data,created_at)
  values (
    v_event_id,v_job.user_id,'exam.completed','exam',
    jsonb_build_object(
      'subject',v_subject,'score',v_score,'maxScore',v_max_score,
      'percentage',round((v_score/v_max_score)*100)
    ),v_observed_at
  )
  on conflict(id) do nothing;

  select * into v_event_existing
  from public.cortex_events where id=v_event_id;
  if v_event_existing.user_id is distinct from v_job.user_id
    or v_event_existing.type is distinct from 'exam.completed'
    or v_event_existing.source is distinct from 'exam'
  then
    raise exception 'Cortex event identity conflicts with an existing event';
  end if;

  v_score_result := public.record_exam_score(
    v_job.user_id,
    jsonb_build_object(
      'examId',v_exam_id,
      'submissionIdentity','attempt:'||v_job.attempt_id,
      'subject',v_subject,
      'score',v_score,
      'totalMarks',v_max_score,
      'percentage',v_result_percentage,
      'grade',v_grade,
      'weakAreas',v_weak_areas,
      'strongAreas',v_strong_areas,
      'date',v_observed_at
    )
  );

  for v_topic in select value from jsonb_array_elements(v_payload->'topicScores')
  loop
    v_topic_name := normalize(regexp_replace(
      lower(normalize(btrim(v_topic->>'topic'),NFKC)),
      '[^[:alnum:]]+',' ','g'
    ),NFKC);
    v_topic_name := left(btrim(regexp_replace(v_topic_name,'[[:space:]]+',' ','g')),180);
    v_subject := left(btrim(regexp_replace(
      lower(normalize(btrim(v_payload->>'subject'),NFKC)),
      '[^[:alnum:]]+',' ','g'
    )),180);
    v_percentage := (v_topic->>'percentage')::numeric;

    perform public.project_exam_topic_mastery(
      v_job.user_id,
      v_job.attempt_id,
      v_subject,
      v_topic_name,
      v_percentage,
      v_observed_at,
      nullif(v_payload->>'syllabusId',''),
      nullif(v_topic->>'curriculumTopicKey','')
    );
  end loop;

  perform public.record_exam_completion_analytics(
    v_job.user_id,
    v_event_id,
    v_job.attempt_id,
    btrim(v_payload->>'subject'),
    v_result_percentage,
    v_time_taken,
    jsonb_build_object(
      'examId',v_exam_id,
      'difficulty',v_payload->'difficulty',
      'score',v_score,
      'maxScore',v_max_score,
      'grade',v_grade,
      'weakAreas',v_weak_areas,
      'strongAreas',v_strong_areas,
      'topicCount',jsonb_array_length(v_payload->'topicScores')
    )
  );

  perform public.invalidate_recommendation_cache(v_job.user_id,v_event_id);

  v_notification_key := left('exam-result:'||v_exam_id||':'||v_event_id::text,180);
  insert into public.app_notifications(
    user_id,type,priority,title,body,href,dedupe_key,metadata
  ) values (
    v_job.user_id,
    'exam_result',
    case when v_result_percentage < 50 then 'high' else 'normal' end,
    left('Your '||v_payload->>'subject'||' result is ready',120),
    left(
      'You scored '||v_score::text||'/'||v_max_score::text||' ('||
      round(v_result_percentage)::text||'%). Review your result and use the feedback to guide your next study session.',
      1200
    ),
    '/past-papers',
    v_notification_key,
    jsonb_build_object('examId',v_exam_id,'percentage',round(v_result_percentage),'grade',v_grade)
  )
  on conflict(dedupe_key) do nothing;

  update public.exam_completion_outbox
  set status='completed',completed_at=now(),last_error=null,updated_at=now()
  where id=p_id and status='processing' and claim_token=p_claim_token;

  if not found then
    raise exception 'Outbox lease changed during atomic processing';
  end if;

  return true;
end;
$fn$;

create or replace function public.finish_exam_completion_outbox(
  p_id uuid,
  p_claim_token uuid,
  p_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_user_id uuid;
  v_updated integer;
begin
  select user_id into v_user_id
  from public.exam_completion_outbox
  where id=p_id;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 928374));

  if exists (
    select 1 from public.account_deletion_lifecycle d
    where d.user_id=v_user_id and d.state='frozen'
  ) then
    update public.exam_completion_outbox
    set status='cancelled',last_error='Cancelled because account deletion is frozen',
        completed_at=null,updated_at=now()
    where id=p_id and claim_token=p_claim_token and status in ('pending','processing');
    return found;
  end if;

  update public.exam_completion_outbox
  set status=case when p_error is null then 'completed' else 'pending' end,
      completed_at=case when p_error is null then now() else null end,
      last_error=case when p_error is null then null else left(p_error,1000) end,
      next_attempt_at=case when p_error is null then next_attempt_at
        else now() + make_interval(secs => least(3600, power(2,least(attempts,10))::integer * 15)) end,
      updated_at=now()
  where id=p_id and claim_token=p_claim_token and status='processing';

  get diagnostics v_updated = row_count;
  return v_updated=1;
end;
$fn$;

revoke all on function public.freeze_account_for_deletion(uuid,uuid) from public,anon,authenticated;
revoke all on function public.process_exam_completion_outbox(uuid,uuid) from public,anon,authenticated;
revoke all on function public.claim_exam_completion_outbox(integer) from public,anon,authenticated;
revoke all on function public.finish_exam_completion_outbox(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.freeze_account_for_deletion(uuid,uuid) to service_role;
grant execute on function public.process_exam_completion_outbox(uuid,uuid) to service_role;
grant execute on function public.claim_exam_completion_outbox(integer) to service_role;
grant execute on function public.finish_exam_completion_outbox(uuid,uuid,text) to service_role;
