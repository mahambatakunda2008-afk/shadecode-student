create table if not exists public.study_plan_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null check (length(plan_id) between 1 and 200),
  completed_session_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(completed_session_ids) = 'array'),
  actual_duration_minutes_by_session jsonb not null default '{}'::jsonb check (jsonb_typeof(actual_duration_minutes_by_session) = 'object'),
  completed_at_by_session jsonb not null default '{}'::jsonb check (jsonb_typeof(completed_at_by_session) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_id)
);

alter table public.study_plan_progress enable row level security;
drop policy if exists study_plan_progress_owner_select on public.study_plan_progress;
create policy study_plan_progress_owner_select
  on public.study_plan_progress for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.study_plan_progress to authenticated;

create or replace function public.merge_study_plan_progress(
  p_plan_id text,
  p_completed_session_ids jsonb,
  p_actual_duration_minutes_by_session jsonb,
  p_completed_at_by_session jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user uuid := auth.uid();
  v_result public.study_plan_progress;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_plan_id is null or length(p_plan_id) < 1 or length(p_plan_id) > 200 then
    raise exception 'Invalid study plan id';
  end if;
  if not exists (
    select 1 from public.study_plans sp
    where sp.id::text = p_plan_id and sp.user_id = v_user
  ) then
    raise exception 'Study plan not found or not owned by learner';
  end if;
  if jsonb_typeof(coalesce(p_completed_session_ids, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_completed_session_ids, '[]'::jsonb)) > 10000 then
    raise exception 'Invalid completed session list';
  end if;
  if jsonb_typeof(coalesce(p_actual_duration_minutes_by_session, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_completed_at_by_session, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid study progress maps';
  end if;
  if (select count(*) from jsonb_each(coalesce(p_actual_duration_minutes_by_session, '{}'::jsonb))) > 10000
     or (select count(*) from jsonb_each(coalesce(p_completed_at_by_session, '{}'::jsonb))) > 10000 then
    raise exception 'Study progress map is too large';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_completed_session_ids, '[]'::jsonb)) as items(item)
    where jsonb_typeof(items.item) <> 'string'
       or length(trim(items.item #>> '{}')) < 1
       or length(items.item #>> '{}') > 200
  ) then
    raise exception 'Completed session ids must be non-empty strings';
  end if;
  if exists (
    select 1 from jsonb_each(coalesce(p_actual_duration_minutes_by_session, '{}'::jsonb)) entry
    where length(entry.key) < 1 or length(entry.key) > 200
       or jsonb_typeof(entry.value) <> 'number'
       or case when jsonb_typeof(entry.value) = 'number'
          then (entry.value #>> '{}')::numeric <= 0 or (entry.value #>> '{}')::numeric > 1440
          else true end
  ) then
    raise exception 'Actual study durations must be between 1 and 1440 minutes';
  end if;
  if exists (
    select 1 from jsonb_each(coalesce(p_completed_at_by_session, '{}'::jsonb)) entry
    where length(entry.key) < 1 or length(entry.key) > 200
       or jsonb_typeof(entry.value) <> 'string'
       or (entry.value #>> '{}')::timestamptz > now() + interval '5 minutes'
  ) then
    raise exception 'Completion timestamps must be valid, non-future timestamps';
  end if;

  if exists (
    select 1 from jsonb_object_keys(coalesce(p_actual_duration_minutes_by_session, '{}'::jsonb)) as keys(session_id)
    where not (coalesce(p_completed_session_ids, '[]'::jsonb) ? keys.session_id)
  ) or exists (
    select 1 from jsonb_object_keys(coalesce(p_completed_at_by_session, '{}'::jsonb)) as keys(session_id)
    where not (coalesce(p_completed_session_ids, '[]'::jsonb) ? keys.session_id)
  ) then
    raise exception 'Duration and timestamp entries must belong to completed sessions';
  end if;

  if exists (
    select 1
    from jsonb_array_elements_text(coalesce(p_completed_session_ids, '[]'::jsonb)) submitted(session_id)
    where not exists (
      select 1
      from public.study_plans sp
      cross join lateral jsonb_array_elements(coalesce(sp.plan->'weeklySchedules', '[]'::jsonb)) weeks(week)
      cross join lateral jsonb_array_elements(coalesce(weeks.week->'sessions', '[]'::jsonb)) sessions(session)
      where sp.id::text = p_plan_id
        and sp.user_id = v_user
        and sessions.session->>'id' = submitted.session_id
    )
  ) then
    raise exception 'Progress contains a session outside this study plan';
  end if;

  insert into public.study_plan_progress (
    user_id, plan_id, completed_session_ids,
    actual_duration_minutes_by_session, completed_at_by_session, updated_at
  ) values (
    v_user, p_plan_id,
    coalesce(p_completed_session_ids, '[]'::jsonb),
    coalesce(p_actual_duration_minutes_by_session, '{}'::jsonb),
    coalesce(p_completed_at_by_session, '{}'::jsonb),
    now()
  )
  on conflict (user_id, plan_id) do update set
    completed_session_ids = (
      select coalesce(jsonb_agg(to_jsonb(session_id) order by session_id), '[]'::jsonb)
      from (
        select distinct value as session_id
        from jsonb_array_elements_text(
          public.study_plan_progress.completed_session_ids || excluded.completed_session_ids
        )
      ) merged
    ),
    actual_duration_minutes_by_session =
      public.study_plan_progress.actual_duration_minutes_by_session || excluded.actual_duration_minutes_by_session,
    completed_at_by_session = (
      select coalesce(jsonb_object_agg(session_key,
        case when public.study_plan_progress.completed_at_by_session ? session_key
          then public.study_plan_progress.completed_at_by_session -> session_key
          else excluded.completed_at_by_session -> session_key end
      ), '{}'::jsonb)
      from (
        select key as session_key from jsonb_each(public.study_plan_progress.completed_at_by_session)
        union
        select key as session_key from jsonb_each(excluded.completed_at_by_session)
      ) keys
    ),
    updated_at = now()
  returning * into v_result;

  return jsonb_build_object(
    'planId', v_result.plan_id,
    'completedSessionIds', v_result.completed_session_ids,
    'actualDurationMinutesBySession', v_result.actual_duration_minutes_by_session,
    'completedAtBySession', v_result.completed_at_by_session,
    'updatedAt', v_result.updated_at
  );
end;
$$;

revoke all on function public.merge_study_plan_progress(text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.merge_study_plan_progress(text, jsonb, jsonb, jsonb) to authenticated;
