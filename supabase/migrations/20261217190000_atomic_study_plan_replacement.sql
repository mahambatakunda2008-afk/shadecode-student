create unique index if not exists study_plans_one_active_per_user_idx
  on public.study_plans (user_id)
  where is_active;
drop index if exists public.study_plans_user_active_idx;

create or replace function public.replace_study_plan(p_plan jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan_id uuid;
  v_goal jsonb;
  v_subjects text[];
  v_priority_subjects text[];
  v_target_grade text;
  v_exam_date date;
  v_available_hours numeric;
  v_saved public.study_plans;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_plan) is distinct from 'object' then
    raise exception 'A study plan object is required' using errcode = '22023';
  end if;
  if p_plan->>'userId' is distinct from v_user::text then
    raise exception 'Study plan owner does not match the authenticated learner' using errcode = '42501';
  end if;
  begin
    v_plan_id := (p_plan->>'id')::uuid;
  exception when others then
    raise exception 'Study plan id must be a UUID' using errcode = '22023';
  end;
  v_goal := p_plan->'goals';
  if jsonb_typeof(v_goal) <> 'object' then
    raise exception 'Study plan goals are required' using errcode = '22023';
  end if;
  v_target_grade := v_goal->>'targetGrade';
  if v_target_grade is null or v_target_grade not in ('A*', 'A', 'B', 'C', 'D', 'E', 'U') then
    raise exception 'Invalid target grade' using errcode = '22023';
  end if;
  begin
    v_exam_date := (v_goal->>'examDate')::date;
    v_available_hours := (v_goal->>'availableHoursPerWeek')::numeric;
  exception when others then
    raise exception 'Invalid study plan date or weekly hours' using errcode = '22023';
  end;
  if v_exam_date is null or v_available_hours is null
     or v_exam_date <= current_date or v_available_hours <= 0 or v_available_hours > 168 then
    raise exception 'Exam date or weekly study hours are outside the allowed range' using errcode = '22023';
  end if;
  if jsonb_typeof(v_goal->'subjects') is distinct from 'array'
     or jsonb_array_length(v_goal->'subjects') < 1
     or jsonb_array_length(v_goal->'subjects') > 30 then
    raise exception 'Study plan must contain between 1 and 30 subjects' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_goal->'subjects') as items(value)
    where jsonb_typeof(items.value) <> 'string'
       or length(trim(items.value #>> '{}')) = 0
  ) then
    raise exception 'Study plan subjects must be non-empty strings' using errcode = '22023';
  end if;
  select array_agg(distinct value) into v_subjects
  from jsonb_array_elements_text(v_goal->'subjects') as subjects(value);
  if jsonb_typeof(coalesce(v_goal->'prioritySubjects', '[]'::jsonb)) is distinct from 'array' then
    raise exception 'Priority subjects must be an array' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(coalesce(v_goal->'prioritySubjects', '[]'::jsonb)) priority(value)
    where not (value = any(v_subjects))
  ) then
    raise exception 'Priority subjects must be selected study-plan subjects' using errcode = '22023';
  end if;
  select array_agg(distinct value) into v_priority_subjects
  from jsonb_array_elements_text(coalesce(v_goal->'prioritySubjects', '[]'::jsonb)) as priorities(value);

  -- Serialize plan replacement per learner. The insert and retirement below
  -- commit together, so readers never observe a half-replaced plan.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));

  -- Retire the current row inside this same transaction before inserting.
  -- The partial unique index permits only one active row per learner; if the
  -- replacement insert fails, PostgreSQL rolls this update back as well.
  update public.study_plans
  set is_active = false, updated_at = now()
  where user_id = v_user
    and is_active = true;

  insert into public.study_plans (
    id, user_id, target_grade, exam_date, available_hours_per_week,
    subjects, priority_subjects, plan, is_active, updated_at
  ) values (
    v_plan_id, v_user, v_target_grade, v_exam_date, v_available_hours,
    v_subjects, v_priority_subjects, p_plan, true, now()
  )
  returning * into v_saved;

  return jsonb_build_object('id', v_saved.id, 'plan', v_saved.plan, 'created_at', v_saved.created_at);
end;
$$;

revoke all on function public.replace_study_plan(jsonb) from public, anon;
grant execute on function public.replace_study_plan(jsonb) to authenticated;
