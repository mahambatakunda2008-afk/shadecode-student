begin;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_plan_one uuid := gen_random_uuid();
  v_plan_two uuid := gen_random_uuid();
  v_result jsonb;
  v_active_count integer;
  v_old_active boolean;
  v_plan jsonb;
begin
  insert into auth.users(id) values (v_user), (v_other);
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  execute 'set local role authenticated';

  v_plan := jsonb_build_object(
    'id', v_plan_one,
    'userId', v_user,
    'goals', jsonb_build_object(
      'targetGrade', 'A*',
      'examDate', (current_date + 90)::text,
      'availableHoursPerWeek', 12,
      'subjects', jsonb_build_array('Mathematics', 'Physics'),
      'prioritySubjects', jsonb_build_array('Mathematics')
    ),
    'weeklySchedules', jsonb_build_array(jsonb_build_object(
      'sessions', jsonb_build_array(jsonb_build_object('id', 'math-1'))
    ))
  );
  v_result := public.replace_study_plan(v_plan);
  if v_result->>'id' <> v_plan_one::text or v_result->'plan' <> v_plan then
    raise exception 'First plan was not saved and returned correctly';
  end if;

  v_plan := jsonb_set(v_plan, '{id}', to_jsonb(v_plan_two));
  v_plan := jsonb_set(v_plan, '{createdAt}', to_jsonb(now()::text), true);
  v_result := public.replace_study_plan(v_plan);
  if v_result->>'id' <> v_plan_two::text then
    raise exception 'Replacement plan was not saved';
  end if;

  select count(*) into v_active_count
  from public.study_plans where user_id = v_user and is_active;
  if v_active_count <> 1 then
    raise exception 'Expected exactly one active plan after replacement, found %', v_active_count;
  end if;
  select is_active into v_old_active
  from public.study_plans where id = v_plan_one;
  if v_old_active is distinct from false then
    raise exception 'Previous plan was not archived';
  end if;

  begin
    insert into public.study_plans (
      id, user_id, target_grade, exam_date, available_hours_per_week,
      subjects, plan, is_active
    ) values (
      gen_random_uuid(), v_user, 'A', current_date + 60, 8,
      array['Mathematics'], '{}'::jsonb, true
    );
    raise exception 'Database allowed a second active plan for one learner';
  exception when unique_violation then
    null;
  end;

  begin
    perform public.replace_study_plan(jsonb_set(v_plan, '{userId}', to_jsonb(v_other)));
    raise exception 'RPC accepted a plan owned by a different learner';
  exception when others then
    if sqlerrm = 'RPC accepted a plan owned by a different learner' then raise; end if;
  end;

  begin
    perform public.replace_study_plan(jsonb_set(v_plan, '{goals,prioritySubjects}', '["Chemistry"]'::jsonb));
    raise exception 'RPC accepted a priority subject outside the selected subjects';
  exception when others then
    if sqlerrm = 'RPC accepted a priority subject outside the selected subjects' then raise; end if;
  end;
end
$$;

rollback;
