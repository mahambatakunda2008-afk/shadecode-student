begin;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_other_user uuid := gen_random_uuid();
  v_plan uuid := gen_random_uuid();
  v_other_plan uuid := gen_random_uuid();
  v_first jsonb;
  v_second jsonb;
  v_row public.study_plan_progress;
begin
  insert into auth.users(id) values (v_user), (v_other_user);
  insert into public.study_plans(id, user_id, plan) values
    (v_plan, v_user, '{"weeklySchedules":[{"sessions":[{"id":"session-1"},{"id":"session-2"},{"id":"session-invalid-time"}]}]}'::jsonb),
    (v_other_plan, v_other_user, '{"weeklySchedules":[{"sessions":[{"id":"other-session"}]}]}'::jsonb);
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  execute 'set local role authenticated';

  v_first := public.merge_study_plan_progress(
    v_plan::text,
    '["session-1"]'::jsonb,
    '{"session-1":38}'::jsonb,
    '{"session-1":"2026-12-01T10:00:00Z"}'::jsonb
  );
  v_second := public.merge_study_plan_progress(
    v_plan::text,
    '["session-2","session-1"]'::jsonb,
    '{"session-2":29}'::jsonb,
    '{"session-1":"2026-12-03T10:00:00Z","session-2":"2026-12-02T10:00:00Z"}'::jsonb
  );

  if jsonb_array_length(v_second->'completedSessionIds') <> 2
     or not ((v_second->'completedSessionIds') ? 'session-1')
     or not ((v_second->'completedSessionIds') ? 'session-2') then
    raise exception 'Concurrent-device merge lost a completed session';
  end if;
  if v_second->'actualDurationMinutesBySession'->>'session-1' <> '38'
     or v_second->'actualDurationMinutesBySession'->>'session-2' <> '29' then
    raise exception 'Duration merge lost an existing or incoming value';
  end if;
  if v_second->'completedAtBySession'->>'session-1' <> '2026-12-01T10:00:00Z' then
    raise exception 'Repeated sync rewrote the original completion timestamp';
  end if;

  begin
    perform public.merge_study_plan_progress(
      v_plan::text, '[]'::jsonb, '{"not-completed":12}'::jsonb, '{}'::jsonb
    );
    raise exception 'Duration map accepted a session that was not completed';
  exception when others then
    if sqlerrm = 'Duration map accepted a session that was not completed' then raise; end if;
  end;

  begin
    perform public.merge_study_plan_progress(
      v_plan::text, '["session-invalid-time"]'::jsonb, '{}'::jsonb,
      '{"session-invalid-time":"not-a-timestamp"}'::jsonb
    );
    raise exception 'Invalid completion timestamp was accepted';
  exception when others then
    if sqlerrm = 'Invalid completion timestamp was accepted' then raise; end if;
  end;

  select * into v_row from public.study_plan_progress where user_id = v_user and plan_id = v_plan::text;
  if v_row is null then raise exception 'Merged progress was not persisted'; end if;

  perform set_config('request.jwt.claim.sub', v_other_user::text, true);
  begin
    perform public.merge_study_plan_progress(
      v_plan::text, '["session-1"]'::jsonb, '{}'::jsonb, '{}'::jsonb
    );
    raise exception 'A learner wrote progress to another learner study plan';
  exception when others then
    if sqlerrm = 'A learner wrote progress to another learner study plan' then raise; end if;
  end;
  v_first := public.merge_study_plan_progress(
    v_other_plan::text, '["other-session"]'::jsonb, '{}'::jsonb, '{}'::jsonb
  );
  if jsonb_array_length(v_first->'completedSessionIds') <> 1
     or not ((v_first->'completedSessionIds') ? 'other-session') then
    raise exception 'A second learner received another learner progress';
  end if;
end
$$;

rollback;
