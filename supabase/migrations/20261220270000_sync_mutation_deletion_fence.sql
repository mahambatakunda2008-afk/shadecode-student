-- Fence the authenticated offline-sync RPC with the same per-user lock as account deletion.
-- Requires 20261220180000_atomic_exam_outbox_deletion_fence.sql to have been applied first.

create or replace function public.lock_active_account_for_write()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  -- This is the same lock key and seed used by freeze_account_for_deletion.
  -- A sync transaction and a freeze therefore serialize instead of racing.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 928374));

  if exists (
    select 1
    from public.account_deletion_lifecycle d
    where d.user_id = v_user and d.state = 'frozen'
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'Account is frozen';
  end if;
end;
$fn$;

revoke all on function public.lock_active_account_for_write() from public, anon;
grant execute on function public.lock_active_account_for_write() to authenticated;

create or replace function public.apply_sync_mutation(
  p_store text,
  p_operation text,
  p_record_id text,
  p_payload jsonb,
  p_base_version bigint,
  p_client_version bigint,
  p_device_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid := auth.uid();
  v_current bigint := 0;
  v_current_device text;
  v_current_client_version bigint := 0;
  v_new bigint;
  v_existing_user uuid;
  v_existing boolean := false;
  v_progress integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  -- Acquire the lifecycle lock and reject frozen users before reading or writing
  -- sync revisions or domain records. The lock remains held until transaction end.
  perform public.lock_active_account_for_write();

  if p_store not in ('tasks','subjects','learn_lessons') then raise exception 'Store is not syncable'; end if;
  if p_operation not in ('create','update','delete') then raise exception 'Invalid operation'; end if;
  if p_record_id is null or length(p_record_id) > 200 then raise exception 'Invalid record id'; end if;
  if p_base_version is null or p_base_version < 0 or p_client_version is null or p_client_version < 0 then raise exception 'Invalid version'; end if;
  if p_device_id is null or length(p_device_id) < 1 or length(p_device_id) > 200 then raise exception 'Invalid device id'; end if;

  if p_store = 'tasks' then
    select true, user_id into v_existing, v_existing_user from public.tasks where id::text = p_record_id limit 1;
  elsif p_store = 'subjects' then
    select true, user_id into v_existing, v_existing_user from public.subjects where id::text = p_record_id limit 1;
  else
    select true, user_id into v_existing, v_existing_user from public.learn_lessons where id::text = p_record_id limit 1;
  end if;

  if v_existing and (v_existing_user is null or v_existing_user <> v_user) then
    raise exception 'Record ownership does not match authenticated user';
  end if;

  if p_store = 'learn_lessons' and p_payload->>'sync_kind' = 'progress' and p_operation = 'delete' then
    raise exception 'Lesson progress cannot delete its parent lesson';
  end if;

  insert into public.sync_revisions(user_id,store,record_id,version,device_id,client_version,updated_at)
  values(v_user,p_store,p_record_id,0,p_device_id,0,now())
  on conflict (user_id,store,record_id) do nothing;

  select version,device_id,coalesce(client_version,0) into v_current,v_current_device,v_current_client_version
  from public.sync_revisions where user_id=v_user and store=p_store and record_id=p_record_id for update;

  if p_base_version <> v_current then
    if v_current_device=p_device_id and p_client_version <= v_current_client_version then
      return jsonb_build_object('ok',true,'status','already-applied','version',v_current,'store',p_store,'recordId',p_record_id);
    end if;
    return jsonb_build_object('ok',true,'status','conflict','currentVersion',v_current,'clientVersion',p_client_version,'currentDeviceId',v_current_device,'store',p_store,'recordId',p_record_id);
  end if;

  v_new := greatest(v_current+1,p_client_version);

  if p_operation='delete' then
    if p_store='tasks' then delete from public.tasks where id::text=p_record_id and user_id=v_user;
    elsif p_store='subjects' then delete from public.subjects where id::text=p_record_id and user_id=v_user;
    else delete from public.learn_lessons where id::text=p_record_id and user_id=v_user; end if;
  elsif p_store='tasks' then
    insert into public.tasks(id,user_id,subject_id,title,completed) values(p_record_id::uuid,v_user,nullif(p_payload->>'subject_id','')::uuid,coalesce(p_payload->>'title',''),coalesce((p_payload->>'completed')::boolean,false))
    on conflict(id) do update set subject_id=excluded.subject_id,title=excluded.title,completed=excluded.completed where public.tasks.user_id=v_user;
  elsif p_store='subjects' then
    insert into public.subjects(id,user_id,name) values(p_record_id::uuid,v_user,coalesce(p_payload->>'name',''))
    on conflict(id) do update set name=excluded.name where public.subjects.user_id=v_user;
  elsif p_store='learn_lessons' and p_payload->>'sync_kind'='progress' then
    if coalesce(p_payload->>'progress','') !~ '^(0|[1-9][0-9]?|100)$' then
      raise exception 'Invalid lesson progress';
    end if;
    v_progress := (p_payload->>'progress')::integer;
    if v_progress < 0 or v_progress > 100 then raise exception 'Invalid lesson progress'; end if;
    update public.learn_lessons
    set progress=v_progress, updated_at=now()
    where id::text=p_record_id and user_id=v_user;
    if not found then raise exception 'Lesson not found for progress sync'; end if;
  else
    insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
    values(p_record_id::uuid,v_user,(p_payload->>'subject_id')::uuid,nullif(p_payload->>'topic',''),coalesce(p_payload->>'title',''),coalesce(p_payload->>'description',''),case when p_payload->>'difficulty' in ('easy','medium','hard') then p_payload->>'difficulty' else 'medium' end,coalesce((p_payload->>'progress')::integer,0),p_payload->'blocks')
    on conflict(id) do update set subject_id=excluded.subject_id,topic=excluded.topic,title=excluded.title,description=excluded.description,difficulty=excluded.difficulty,blocks=excluded.blocks
    where public.learn_lessons.user_id=v_user;
  end if;

  update public.sync_revisions set version=v_new,device_id=p_device_id,client_version=p_client_version,updated_at=now()
  where user_id=v_user and store=p_store and record_id=p_record_id;

  return jsonb_build_object('ok',true,'status','accepted','version',v_new,'store',p_store,'recordId',p_record_id);
end;
$fn$;

revoke all on function public.apply_sync_mutation(text,text,text,jsonb,bigint,bigint,text) from public, anon;
grant execute on function public.apply_sync_mutation(text,text,text,jsonb,bigint,bigint,text) to authenticated, service_role;
