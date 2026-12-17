begin;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_first jsonb;
  v_second jsonb;
  v_row public.study_plan_progress;
begin
  insert into auth.users(id) values (v_user);
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  execute 'set local role authenticated';

  v_first := public.merge_study_plan_progress(
    'plan-a',
    '["session-1"]'::jsonb,
    '{"session-1":38}'::jsonb,
    '{"session-1":"2026-12-01T10:00:00Z"}'::jsonb
  );
  v_second := public.merge_study_plan_progress(
    'plan-a',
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
  if v_second->'completedAtBySession'->>'session-1' <> '2026-12-01T10:00:00+00:00' then
    raise exception 'Repeated sync rewrote the original completion timestamp';
  end if;

  select * into v_row from public.study_plan_progress where user_id = v_user and plan_id = 'plan-a';
  if v_row is null then raise exception 'Merged progress was not persisted'; end if;

  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin
    perform public.merge_study_plan_progress('plan-a','[]'::jsonb,'{}'::jsonb,'{}'::jsonb);
    raise exception 'A second learner unexpectedly merged into the first learner identity';
  exception when others then
    if sqlerrm = 'A second learner unexpectedly merged into the first learner identity' then raise; end if;
  end;
end
$$;

rollback;
