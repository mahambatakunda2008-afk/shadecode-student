-- Durable, resumable baseline diagnostic attempts.
-- Item snapshots (including answer keys) are written by trusted server code only.
-- Learners may checkpoint one response at a time through the owner-checked RPC.

create table if not exists public.learner_baseline_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  curriculum_version_id uuid references public.curriculum_versions(id) on delete set null,
  syllabus_id text,
  assessment_version text not null,
  item_set jsonb not null check (case when jsonb_typeof(item_set) = 'array' then jsonb_array_length(item_set) between 1 and 40 else false end),
  responses jsonb not null default '{}'::jsonb check (jsonb_typeof(responses) = 'object'),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'abandoned')),
  revision integer not null default 0 check (revision >= 0),
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, user_id)
);

create index if not exists learner_baseline_attempts_owner_recent_idx
  on public.learner_baseline_attempts(user_id, created_at desc);
create index if not exists learner_baseline_attempts_owner_subject_open_idx
  on public.learner_baseline_attempts(user_id, subject_id, updated_at desc)
  where status = 'in_progress';

alter table public.learner_baseline_attempts enable row level security;
revoke all on public.learner_baseline_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.learner_baseline_attempts to service_role;

create or replace function public.save_learner_baseline_response(
  p_attempt_id uuid,
  p_item_id text,
  p_response jsonb,
  p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.learner_baseline_attempts%rowtype;
  v_item jsonb;
  v_existing jsonb;
  v_next jsonb;
begin
  if v_user_id is null then raise exception 'Unauthorized'; end if;
  if p_item_id is null or length(trim(p_item_id)) = 0 or length(p_item_id) > 160
     or p_operation_id is null
     or jsonb_typeof(p_response) <> 'object'
     or coalesce(jsonb_typeof(p_response->'selectedIndex') <> 'number', true)
     or coalesce((p_response->>'selectedIndex') !~ '^[0-3]
     or (p_response ? 'confidence' and (
       coalesce(jsonb_typeof(p_response->'confidence') <> 'number', true)
       or (p_response->>'confidence')::numeric < 0
       or (p_response->>'confidence')::numeric > 1
     )) then
    raise exception 'Invalid baseline response';
  end if;

  select * into v_attempt
  from public.learner_baseline_attempts
  where id = p_attempt_id and user_id = v_user_id
  for update;
  if not found then raise exception 'Baseline attempt not found'; end if;
  if v_attempt.status <> 'in_progress' then
    raise exception 'Baseline attempt is not editable';
  end if;

  select value into v_item
  from jsonb_array_elements(v_attempt.item_set)
  where value->>'id' = p_item_id;
  if v_item is null then raise exception 'Question does not belong to this attempt'; end if;

  v_existing := v_attempt.responses->p_item_id;
  if v_existing->>'operationId' = p_operation_id::text then
    return jsonb_build_object('status', 'saved', 'revision', v_attempt.revision, 'replayed', true);
  end if;

  v_next := p_response || jsonb_build_object(
    'operationId', p_operation_id::text,
    'savedAt', now()
  );

  update public.learner_baseline_attempts
  set responses = responses || jsonb_build_object(p_item_id, v_next),
      revision = revision + 1,
      updated_at = now()
  where id = p_attempt_id and user_id = v_user_id
  returning * into v_attempt;

  return jsonb_build_object(
    'status', 'saved',
    'revision', v_attempt.revision,
    'answeredCount', (select count(*) from jsonb_object_keys(v_attempt.responses))
  );
end;
$$;

revoke all on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) to authenticated;
, true)
     or (p_response ? 'confidence' and (
       jsonb_typeof(p_response->'confidence') <> 'number'
       or (p_response->>'confidence')::numeric < 0
       or (p_response->>'confidence')::numeric > 1
     )) then
    raise exception 'Invalid baseline response';
  end if;

  select * into v_attempt
  from public.learner_baseline_attempts
  where id = p_attempt_id and user_id = v_user_id
  for update;
  if not found then raise exception 'Baseline attempt not found'; end if;
  if v_attempt.status <> 'in_progress' then
    raise exception 'Baseline attempt is not editable';
  end if;

  select value into v_item
  from jsonb_array_elements(v_attempt.item_set)
  where value->>'id' = p_item_id;
  if v_item is null then raise exception 'Question does not belong to this attempt'; end if;

  v_existing := v_attempt.responses->p_item_id;
  if v_existing->>'operationId' = p_operation_id::text then
    return jsonb_build_object('status', 'saved', 'revision', v_attempt.revision, 'replayed', true);
  end if;

  v_next := p_response || jsonb_build_object(
    'operationId', p_operation_id::text,
    'savedAt', now()
  );

  update public.learner_baseline_attempts
  set responses = responses || jsonb_build_object(p_item_id, v_next),
      revision = revision + 1,
      updated_at = now()
  where id = p_attempt_id and user_id = v_user_id
  returning * into v_attempt;

  return jsonb_build_object(
    'status', 'saved',
    'revision', v_attempt.revision,
    'answeredCount', (select count(*) from jsonb_object_keys(v_attempt.responses))
  );
end;
$$;

revoke all on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) to authenticated;
