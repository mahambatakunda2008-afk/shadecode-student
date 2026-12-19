-- Server-authoritative compare-and-swap for cross-device Exam Sim sync.
-- IndexedDB remains the local source of truth. This table is only the cloud replica.
create table if not exists public.exam_attempt_sync (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id text not null check (char_length(attempt_id) between 1 and 200),
  server_revision bigint not null check (server_revision > 0),
  last_device_id text not null check (char_length(last_device_id) between 1 and 200),
  status text not null check (status in ('active', 'submitted')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, attempt_id)
);

create table if not exists public.exam_attempt_sync_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id text not null,
  operation_id uuid not null,
  base_server_revision bigint not null check (base_server_revision >= 0),
  status text not null check (status in ('active', 'submitted')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  accepted_server_revision bigint not null check (accepted_server_revision > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, attempt_id, operation_id),
  foreign key (user_id, attempt_id)
    references public.exam_attempt_sync(user_id, attempt_id) on delete cascade
);

alter table public.exam_attempt_sync enable row level security;
alter table public.exam_attempt_sync_operations enable row level security;
drop policy if exists exam_attempt_sync_owner_all on public.exam_attempt_sync;
create policy exam_attempt_sync_owner_all on public.exam_attempt_sync
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists exam_attempt_sync_operations_owner_all on public.exam_attempt_sync_operations;
create policy exam_attempt_sync_operations_owner_all on public.exam_attempt_sync_operations
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.exam_attempt_sync, public.exam_attempt_sync_operations from public, anon;
grant select, insert, update, delete on public.exam_attempt_sync to authenticated;
grant select, insert, update, delete on public.exam_attempt_sync_operations to authenticated;

create or replace function public.sync_exam_attempt_cas(
  p_attempt_id text,
  p_base_server_revision bigint,
  p_operation_id uuid,
  p_device_id text,
  p_status text,
  p_payload jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_saved public.exam_attempt_sync%rowtype;
  v_operation public.exam_attempt_sync_operations%rowtype;
  v_next_revision bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_attempt_id is null or char_length(p_attempt_id) not between 1 and 200
     or p_base_server_revision is null or p_base_server_revision < 0
     or p_operation_id is null
     or p_device_id is null or char_length(p_device_id) not between 1 and 200
     or p_status not in ('active', 'submitted')
     or p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or p_payload->>'attemptId' is distinct from p_attempt_id
     or p_payload->>'userId' is distinct from v_user_id::text
     or p_payload->>'status' is distinct from p_status then
    raise exception 'Invalid exam attempt sync payload' using errcode = '22023';
  end if;

  -- Serialize even the first insert, where no row exists yet to lock.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_attempt_id, 0));

  select * into v_operation
  from public.exam_attempt_sync_operations
  where user_id = v_user_id and attempt_id = p_attempt_id and operation_id = p_operation_id;

  if found then
    if v_operation.base_server_revision <> p_base_server_revision
       or v_operation.status <> p_status
       or v_operation.payload <> p_payload then
      raise exception 'Idempotency key reused with a different request' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'status', 'already-applied',
      'serverRevision', v_operation.accepted_server_revision
    );
  end if;

  select * into v_saved
  from public.exam_attempt_sync
  where user_id = v_user_id and attempt_id = p_attempt_id
  for update;

  if not found then
    if p_base_server_revision <> 0 then
      return jsonb_build_object('status', 'conflict', 'serverRevision', 0, 'cloudSnapshot', null);
    end if;
    insert into public.exam_attempt_sync (
      user_id, attempt_id, server_revision, last_device_id, status, payload, updated_at
    ) values (v_user_id, p_attempt_id, 1, p_device_id, p_status, p_payload, now())
    returning * into v_saved;
  else
    if v_saved.status = 'submitted' or p_base_server_revision <> v_saved.server_revision then
      return jsonb_build_object(
        'status', 'conflict',
        'serverRevision', v_saved.server_revision,
        'cloudSnapshot', jsonb_build_object(
          'attemptId', v_saved.attempt_id,
          'deviceId', v_saved.last_device_id,
          'status', v_saved.status,
          'payload', v_saved.payload,
          'updatedAt', v_saved.updated_at
        )
      );
    end if;
    v_next_revision := v_saved.server_revision + 1;
    update public.exam_attempt_sync
    set server_revision = v_next_revision,
        last_device_id = p_device_id,
        status = p_status,
        payload = p_payload,
        updated_at = now()
    where user_id = v_user_id and attempt_id = p_attempt_id
    returning * into v_saved;
  end if;

  insert into public.exam_attempt_sync_operations (
    user_id, attempt_id, operation_id, base_server_revision, status, payload, accepted_server_revision
  ) values (
    v_user_id, p_attempt_id, p_operation_id, p_base_server_revision, p_status, p_payload, v_saved.server_revision
  );

  return jsonb_build_object('status', 'accepted', 'serverRevision', v_saved.server_revision);
end;
$$;

revoke all on function public.sync_exam_attempt_cas(text, bigint, uuid, text, text, jsonb) from public, anon;
grant execute on function public.sync_exam_attempt_cas(text, bigint, uuid, text, text, jsonb) to authenticated;

create or replace function public.get_my_exam_attempts()
returns setof public.exam_attempt_sync
language sql
security invoker
set search_path = public, auth, pg_catalog
as $$
  select * from public.exam_attempt_sync
  where user_id = auth.uid()
  order by updated_at desc
  limit 100;
$$;
revoke all on function public.get_my_exam_attempts() from public, anon;
grant execute on function public.get_my_exam_attempts() to authenticated;
