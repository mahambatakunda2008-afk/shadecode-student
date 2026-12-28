-- Run after the Exam Attempt CAS migration with:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/exam_attempt_sync_cas.test.sql
-- The test is transactional and rolls back all fixture data.
begin;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_attempt text := 'cas-test-' || gen_random_uuid()::text;
  v_op_one uuid := gen_random_uuid();
  v_op_two uuid := gen_random_uuid();
  v_payload_one jsonb;
  v_payload_two jsonb;
  v_result jsonb;
  v_cloud public.exam_attempt_sync%rowtype;
begin
  insert into auth.users(id) values (v_user), (v_other);
  -- Seed another learner's row as the database owner before switching to the client role.
  insert into public.exam_attempt_sync (
    user_id, attempt_id, server_revision, last_device_id, status, payload
  ) values (
    v_other, 'other-account-' || v_attempt, 1, 'other-device', 'active',
    jsonb_build_object('attemptId', 'other-account-' || v_attempt, 'userId', v_other, 'status', 'active')
  );
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  execute 'set local role authenticated';

  v_payload_one := jsonb_build_object('attemptId', v_attempt, 'userId', v_user, 'status', 'active', 'answers', jsonb_build_array('A'));
  v_result := public.sync_exam_attempt_cas(v_attempt, 0, v_op_one, 'device-a', 'active', v_payload_one);
  if v_result->>'status' <> 'accepted' or (v_result->>'serverRevision')::bigint <> 1 then
    raise exception 'First snapshot should be accepted at revision 1: %', v_result;
  end if;

  if (select count(*) from public.get_my_exam_attempts()) <> 1 then
    raise exception 'Authenticated restore must expose only the current learner''s rows';
  end if;

  -- Exact retry is idempotent and must not increment the server revision.
  v_result := public.sync_exam_attempt_cas(v_attempt, 0, v_op_one, 'device-a', 'active', v_payload_one);
  if v_result->>'status' <> 'already-applied' or (v_result->>'serverRevision')::bigint <> 1 then
    raise exception 'Exact retry was not idempotent: %', v_result;
  end if;

  -- Reusing an operation ID with a changed payload is rejected.
  begin
    perform public.sync_exam_attempt_cas(v_attempt, 0, v_op_one, 'device-a', 'active',
      jsonb_set(v_payload_one, '{answers}', '["B"]'::jsonb));
    raise exception 'Changed payload reused an idempotency key';
  exception when sqlstate '22023' then null;
  end;

  -- Authenticated clients must not be able to bypass the CAS function with direct writes.
  begin
    insert into public.exam_attempt_sync (
      user_id, attempt_id, server_revision, last_device_id, status, payload
    ) values (
      v_user, 'direct-write-' || v_attempt, 99, 'device-x', 'active',
      jsonb_build_object('attemptId', 'direct-write-' || v_attempt, 'userId', v_user, 'status', 'active')
    );
    raise exception 'Authenticated client bypassed the CAS RPC with a direct table write';
  exception when insufficient_privilege then null;
  end;

  v_payload_two := jsonb_build_object('attemptId', v_attempt, 'userId', v_user, 'status', 'active', 'answers', jsonb_build_array('C'));
  -- A stale device's arbitrarily large local counter is irrelevant: base 0 conflicts.
  v_result := public.sync_exam_attempt_cas(v_attempt, 0, v_op_two, 'device-b', 'active', v_payload_two);
  if v_result->>'status' <> 'conflict' or (v_result->>'serverRevision')::bigint <> 1 then
    raise exception 'Stale base revision should conflict: %', v_result;
  end if;
  select * into v_cloud from public.exam_attempt_sync where user_id = v_user and attempt_id = v_attempt;
  if v_cloud.payload <> v_payload_one then raise exception 'Stale device overwrote cloud snapshot'; end if;

  -- A fresh-base submit is accepted and becomes terminal.
  v_payload_two := jsonb_set(v_payload_two, '{status}', '"submitted"'::jsonb);
  v_result := public.sync_exam_attempt_cas(v_attempt, 1, v_op_two, 'device-b', 'submitted', v_payload_two);
  if v_result->>'status' <> 'accepted' or (v_result->>'serverRevision')::bigint <> 2 then
    raise exception 'Fresh submitted snapshot should be accepted: %', v_result;
  end if;

  v_payload_one := jsonb_set(v_payload_one, '{answers}', '["D"]'::jsonb);
  v_result := public.sync_exam_attempt_cas(v_attempt, 2, gen_random_uuid(), 'device-a', 'active',
    jsonb_set(v_payload_one, '{status}', '"active"'::jsonb));
  if v_result->>'status' <> 'conflict' or (v_result->>'serverRevision')::bigint <> 2 then
    raise exception 'Submitted attempt must be terminal: %', v_result;
  end if;

  begin
    perform public.sync_exam_attempt_cas(v_attempt, 0, gen_random_uuid(), 'device-x', 'active',
      jsonb_set(v_payload_one, '{userId}', to_jsonb(v_other::text)));
    raise exception 'RPC accepted another account payload';
  exception when sqlstate '22023' then null;
  end;
end
$$;

rollback;
