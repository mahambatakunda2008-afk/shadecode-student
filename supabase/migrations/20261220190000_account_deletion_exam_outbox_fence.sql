-- Account deletion fence for exam-completion processing.
-- This migration is intentionally staged on a feature branch. Do not apply
-- to production until both workers are switched to process_exam_completion_outbox.

create table if not exists public.account_deletion_lifecycle (
  user_id uuid primary key,
  state text not null check (state in ('frozen')),
  frozen_at timestamptz not null default now(),
  request_id uuid,
  reason text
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
as $$
declare
  updated_count integer;
begin
  if p_user_id is null or p_result is null or p_event is null
     or jsonb_typeof(p_event) <> 'object' then
    raise exception 'Exam result and completion event are required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 731942));

  if exists (
    select 1 from public.account_deletion_lifecycle
    where user_id = p_user_id and state = 'frozen'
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
$$;

create or replace function public.claim_exam_completion_outbox(p_limit integer default 10)
returns table(id uuid,user_id uuid,attempt_id text,payload jsonb,claim_token uuid,attempts integer)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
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
    for update skip locked
    limit greatest(1,least(coalesce(p_limit,10),50))
  ), claimed as (
    update public.exam_completion_outbox o
    set status='processing',
        claim_token=gen_random_uuid(),
        attempts=o.attempts+1,
        updated_at=now()
    from candidates c
    where o.id=c.id
    returning o.id,o.user_id,o.attempt_id,o.payload,o.claim_token,o.attempts
  )
  select * from claimed;
end;
$$;

create or replace function public.freeze_account_for_deletion(
  p_user_id uuid,
  p_request_id uuid default null,
  p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_user_id is null then
    raise exception 'Account identity is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 731942));

  insert into public.account_deletion_lifecycle(user_id,state,request_id,reason)
  values (p_user_id,'frozen',p_request_id,left(p_reason,500))
  on conflict (user_id) do update
    set state='frozen',
        frozen_at=least(public.account_deletion_lifecycle.frozen_at,now()),
        request_id=coalesce(excluded.request_id,public.account_deletion_lifecycle.request_id),
        reason=coalesce(excluded.reason,public.account_deletion_lifecycle.reason);

  update public.exam_completion_outbox
  set status='cancelled',
      last_error='Cancelled because account deletion was requested',
      updated_at=now()
  where user_id=p_user_id and status in ('pending','processing');

  return true;
end;
$$;

create or replace function public.process_exam_completion_outbox(
  p_id uuid,
  p_claim_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_job public.exam_completion_outbox%rowtype;
  v_payload jsonb;
  v_topic jsonb;
  v_event jsonb;
  v_subject text;
  v_percentage numeric;
  v_score_identity text;
  v_existing public.cortex_events%rowtype;
begin
  select o.user_id into v_job.user_id
  from public.exam_completion_outbox o where o.id=p_id;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_job.user_id::text, 731942));

  select * into v_job
  from public.exam_completion_outbox
  where id=p_id
  for update;

  if not found or v_job.status <> 'processing' or v_job.claim_token <> p_claim_token then
    return false;
  end if;

  if exists (
    select 1 from public.account_deletion_lifecycle
    where user_id=v_job.user_id and state='frozen'
  ) then
    update public.exam_completion_outbox
    set status='cancelled',last_error='Account deletion fence is active',updated_at=now()
    where id=p_id;
    return false;
  end if;

  v_payload := v_job.payload;
  if jsonb_typeof(v_payload) <> 'object'
     or nullif(v_payload->>'eventId','') is null
     or nullif(v_payload->>'examId','') is null
     or nullif(v_payload->>'subject','') is null
     or coalesce(v_payload->>'score','') !~ '^-?[0-9]+([.][0-9]+)?$'
     or coalesce(v_payload->>'maxScore','') !~ '^[0-9]+([.][0-9]+)?$'
     or coalesce(v_payload->>'percentage','') !~ '^[0-9]+([.][0-9]+)?$'
     or coalesce(v_payload->>'timeTaken','') !~ '^[0-9]+([.][0-9]+)?$'
     or (v_payload->>'maxScore')::numeric <= 0
     or (v_payload->>'percentage')::numeric < 0
     or (v_payload->>'percentage')::numeric > 100
     or jsonb_typeof(coalesce(v_payload->'topicScores','[]'::jsonb)) <> 'array' then
    raise exception 'Exam outbox payload failed validation';
  end if;

  if jsonb_typeof(coalesce(v_payload->'weakAreas','[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(v_payload->'strongAreas','[]'::jsonb)) <> 'array' then
    raise exception 'Exam feedback payload failed validation';
  end if;

  for v_topic in select value from jsonb_array_elements(coalesce(v_payload->'topicScores','[]'::jsonb))
  loop
    if jsonb_typeof(v_topic) <> 'object'
       or nullif(v_topic->>'topic','') is null
       or coalesce(v_topic->>'percentage','') !~ '^[0-9]+([.][0-9]+)?$'
       or (v_topic->>'percentage')::numeric < 0
       or (v_topic->>'percentage')::numeric > 100 then
      raise exception 'Exam topic mastery payload failed validation';
    end if;
  end loop;

  v_subject := trim(v_payload->>'subject');
  v_percentage := (v_payload->>'percentage')::numeric;
  v_score_identity := 'attempt:' || v_job.attempt_id;

  v_event := jsonb_build_object(
    'subject',v_subject,
    'score',(v_payload->>'score')::numeric,
    'maxScore',(v_payload->>'maxScore')::numeric,
    'percentage',round(((v_payload->>'score')::numeric / (v_payload->>'maxScore')::numeric) * 100)
  );

  insert into public.cortex_events(id,user_id,type,source,data,created_at)
  values ((v_payload->>'eventId')::uuid,v_job.user_id,'exam.completed','exam',v_event,now())
  on conflict (id) do nothing;

  select * into v_existing from public.cortex_events
  where id=(v_payload->>'eventId')::uuid;
  if not found or v_existing.user_id <> v_job.user_id
     or v_existing.type <> 'exam.completed' or v_existing.source <> 'exam'\n     or v_existing.data is distinct from v_event then
    raise exception 'Cortex event identity conflict';
  end if;

  perform public.record_exam_score(v_job.user_id,jsonb_build_object(
    'examId',v_payload->>'examId',
    'submissionIdentity',v_score_identity,
    'subject',v_subject,
    'score',(v_payload->>'score')::numeric,
    'totalMarks',(v_payload->>'maxScore')::numeric,
    'percentage',v_percentage,
    'grade',coalesce(v_payload->>'grade',''),
    'weakAreas',coalesce(v_payload->'weakAreas','[]'::jsonb),
    'strongAreas',coalesce(v_payload->'strongAreas','[]'::jsonb),
    'date',now()
  ));

  for v_topic in select value from jsonb_array_elements(coalesce(v_payload->'topicScores','[]'::jsonb))
  loop
    perform public.project_exam_topic_mastery(
      v_job.user_id,
      v_job.attempt_id,
      trim(regexp_replace(lower(v_subject),'[^[:alnum:]]+',' ','g')),
      trim(regexp_replace(lower(v_topic->>'topic'),'[^[:alnum:]]+',' ','g')),
      (v_topic->>'percentage')::numeric,
      now(),
      nullif(v_payload->>'syllabusId',''),
      nullif(v_topic->>'curriculumTopicKey','')
    );
  end loop;

  perform public.record_exam_completion_analytics(
    v_job.user_id,
    (v_payload->>'eventId')::uuid,
    v_job.attempt_id,
    v_subject,
    v_percentage,
    greatest(0,floor((v_payload->>'timeTaken')::numeric)::integer),
    jsonb_build_object(
      'examId',v_payload->>'examId',
      'difficulty',v_payload->>'difficulty',
      'score',(v_payload->>'score')::numeric,
      'maxScore',(v_payload->>'maxScore')::numeric,
      'grade',v_payload->>'grade',
      'weakAreas',coalesce(v_payload->'weakAreas','[]'::jsonb),
      'strongAreas',coalesce(v_payload->'strongAreas','[]'::jsonb),
      'topicCount',jsonb_array_length(coalesce(v_payload->'topicScores','[]'::jsonb))
    )
  );

  perform public.invalidate_recommendation_cache(v_job.user_id,(v_payload->>'eventId')::uuid);

  insert into public.app_notifications(
    user_id,type,priority,title,body,href,dedupe_key,metadata
  ) values (
    v_job.user_id,
    'exam_result',
    case when v_percentage < 50 then 'high' else 'normal' end,
    'Your ' || left(v_subject,70) || ' result is ready',
    'You scored ' || (v_payload->>'score') || '/' || (v_payload->>'maxScore') ||
      ' (' || round(v_percentage)::text || '%). Review your result and use the feedback to guide your next study session.',
    '/past-papers',
    'exam-result:' || left((v_payload->>'examId') || ':' || (v_payload->>'eventId'),180),
    jsonb_build_object(
      'examId',v_payload->>'examId',
      'percentage',round(v_percentage),
      'grade',v_payload->>'grade'
    )
  )
  on conflict (dedupe_key) do nothing;

  update public.exam_completion_outbox
  set status='completed',completed_at=now(),last_error=null,updated_at=now()
  where id=p_id and status='processing' and claim_token=p_claim_token;

  if not found then
    raise exception 'Exam outbox lease changed during atomic processing';
  end if;

  return true;
end;
$$;

create or replace function public.finish_exam_completion_outbox(
  p_id uuid,
  p_claim_token uuid,
  p_error text default null
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  updated_count integer;
begin
  update public.exam_completion_outbox o
  set status=case when p_error is null then 'completed' else 'pending' end,
      completed_at=case when p_error is null then now() else null end,
      last_error=case when p_error is null then null else left(p_error,1000) end,
      next_attempt_at=case when p_error is null then next_attempt_at
        else now() + make_interval(secs => least(3600, power(2,least(attempts,10))::integer * 15)) end,
      updated_at=now()
  where o.id=p_id and o.claim_token=p_claim_token and o.status='processing'
    and not exists (
      select 1 from public.account_deletion_lifecycle d
      where d.user_id=o.user_id and d.state='frozen'
    );

  get diagnostics updated_count = row_count;
  return updated_count=1;
end;
$$;

revoke all on function public.complete_exam_submission(uuid,text,text,uuid,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.claim_exam_completion_outbox(integer) from public,anon,authenticated;
revoke all on function public.finish_exam_completion_outbox(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.freeze_account_for_deletion(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.process_exam_completion_outbox(uuid,uuid) from public,anon,authenticated;

grant execute on function public.complete_exam_submission(uuid,text,text,uuid,jsonb,jsonb) to service_role;
grant execute on function public.claim_exam_completion_outbox(integer) to service_role;
grant execute on function public.finish_exam_completion_outbox(uuid,uuid,text) to service_role;
grant execute on function public.freeze_account_for_deletion(uuid,uuid,text) to service_role;
grant execute on function public.process_exam_completion_outbox(uuid,uuid) to service_role;
