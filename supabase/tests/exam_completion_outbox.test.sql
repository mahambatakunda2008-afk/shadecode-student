-- Run with psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/exam_completion_outbox.test.sql
-- All writes are rolled back.
begin;
set local role service_role;

do $$
declare
  v_user uuid := '12ac76a5-a686-47af-bbce-9eb69ca5dc00'::uuid;
  v_attempt text := 'outbox-regression-' || gen_random_uuid()::text;
  v_hash text := repeat('b',64);
  v_claim record;
  v_finalized boolean;
  v_job record;
  v_reclaimed record;
  v_extra record;
  v_retry_at timestamptz;
begin
  select * into v_claim
  from public.claim_exam_submission(v_user,v_attempt,v_hash);
  if v_claim.state <> 'claimed' then
    raise exception 'Expected new submission claim; got %',v_claim.state;
  end if;

  v_finalized := public.complete_exam_submission(
    v_user,v_attempt,v_hash,v_claim.claim_token,
    jsonb_build_object('percentage',80),
    jsonb_build_object('eventId',gen_random_uuid(),'subject','Outbox test','score',8,'maxScore',10)
  );
  if not v_finalized then raise exception 'Submission did not finalize'; end if;

  -- Repeating the same completed submission returns the saved result, not a new claim.
  select * into v_claim
  from public.claim_exam_submission(v_user,v_attempt,v_hash);
  if v_claim.state <> 'completed' or v_claim.saved_result->>'percentage' <> '80' then
    raise exception 'Expected an idempotent completed replay; got %',v_claim.state;
  end if;

  -- Reusing an attempt ID with different content must never overwrite the first result.
  select * into v_claim
  from public.claim_exam_submission(v_user,v_attempt,repeat('c',64));
  if v_claim.state <> 'payload_conflict' then
    raise exception 'Expected payload conflict for changed submission; got %',v_claim.state;
  end if;

  if (select count(*) from public.exam_completion_outbox where user_id=v_user and attempt_id=v_attempt) <> 1 then
    raise exception 'Idempotent replay created a duplicate outbox event';
  end if;

  select * into v_job
  from public.claim_exam_completion_outbox(10)
  where attempt_id = v_attempt;
  if v_job.id is null then raise exception 'Completion did not enqueue an outbox job'; end if;

  if not public.finish_exam_completion_outbox(v_job.id,v_job.claim_token,'test transient failure') then
    raise exception 'Outbox failure acknowledgement did not update the job';
  end if;

  select next_attempt_at into v_retry_at
  from public.exam_completion_outbox
  where id = v_job.id;
  if v_retry_at is null or v_retry_at <= now() then
    raise exception 'Failed job did not receive a future retry time';
  end if;

  if (select status from public.exam_completion_outbox where id=v_job.id) <> 'pending' then
    raise exception 'Failed job did not return to pending state';
  end if;

  -- Make the retry eligible without waiting for the production backoff interval.
  update public.exam_completion_outbox
  set next_attempt_at = now() - interval '1 second'
  where id = v_job.id;

  select * into v_reclaimed
  from public.claim_exam_completion_outbox(10)
  where attempt_id = v_attempt;
  if v_reclaimed.id is null or v_reclaimed.claim_token = v_job.claim_token then
    raise exception 'Failed job was not safely reclaimed with a new token';
  end if;

  if not public.finish_exam_completion_outbox(v_reclaimed.id,v_reclaimed.claim_token,null) then
    raise exception 'Reclaimed outbox job did not complete';
  end if;

  if public.finish_exam_completion_outbox(v_job.id,v_job.claim_token,null) then
    raise exception 'Stale worker token was incorrectly allowed to finalize';
  end if;

  if not exists (
    select 1 from public.exam_completion_outbox
    where id = v_reclaimed.id
      and status = 'completed'
      and completed_at is not null
      and last_error is null
  ) then
    raise exception 'Successful retry did not persist the terminal completed state';
  end if;

  -- A completed job must never be returned to another worker.
  select * into v_extra
  from public.claim_exam_completion_outbox(10)
  where attempt_id = v_attempt;
  if v_extra.id is not null then
    raise exception 'Completed outbox job was claimed again';
  end if;
end $$;

rollback;
