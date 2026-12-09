-- Preserve operation-level idempotency for offline replay. A response operation
-- is applied once even if an older queued request is replayed after a newer answer.
create table if not exists public.learner_baseline_response_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  attempt_id uuid not null,
  item_id text not null,
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id),
  foreign key (attempt_id, user_id)
    references public.learner_baseline_attempts(id, user_id) on delete cascade
);

alter table public.learner_baseline_response_operations enable row level security;
revoke all on public.learner_baseline_response_operations from public, anon, authenticated;
grant select, insert, update, delete on public.learner_baseline_response_operations to service_role;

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
  v_item_count integer;
  v_operation public.learner_baseline_response_operations%rowtype;
  v_inserted integer;
  v_next jsonb;
begin
  if v_user_id is null then raise exception 'Unauthorized'; end if;
  if p_item_id is null or length(trim(p_item_id)) = 0 or length(p_item_id) > 160
     or p_operation_id is null
     or jsonb_typeof(p_response) <> 'object'
     or coalesce(jsonb_typeof(p_response->'selectedIndex') <> 'number', true)
     or coalesce((p_response->>'selectedIndex') !~ '^[0-3]$', true)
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

  select count(*)::integer into v_item_count
  from jsonb_array_elements(v_attempt.item_set)
  where value->>'id' = p_item_id;
  if v_item_count <> 1 then raise exception 'Question does not uniquely belong to this attempt'; end if;

  select * into v_operation
  from public.learner_baseline_response_operations
  where user_id = v_user_id and operation_id = p_operation_id;
  if found then
    if v_operation.attempt_id <> p_attempt_id or v_operation.item_id <> p_item_id
       or v_operation.response <> p_response then
      raise exception 'Operation id was already used for another response';
    end if;
    return jsonb_build_object('status', 'saved', 'revision', v_attempt.revision, 'replayed', true);
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'Baseline attempt is not editable';
  end if;

  insert into public.learner_baseline_response_operations(user_id, operation_id, attempt_id, item_id, response)
  values (v_user_id, p_operation_id, p_attempt_id, p_item_id, p_response)
  on conflict (user_id, operation_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    raise exception 'Response operation was concurrently submitted';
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
    'answeredCount', (select count(*) from jsonb_object_keys(v_attempt.responses)),
    'replayed', false
  );
end;
$$;

revoke all on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.save_learner_baseline_response(uuid, text, jsonb, uuid) to authenticated;
