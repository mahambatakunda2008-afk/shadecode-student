-- Authenticated, recent-authenticated deletion request intake.
-- This records intent only. It deliberately does NOT freeze the account or
-- delete data: a staged worker and complete ownership manifest must ship first.

create table if not exists public.account_deletion_requests (
  request_id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'requested'
    check (status in ('requested','processing','manual_review','completed','cancelled')),
  requested_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);

create index if not exists account_deletion_requests_user_recent_idx
  on public.account_deletion_requests(user_id, requested_at desc);

create unique index if not exists account_deletion_requests_one_active_per_user
  on public.account_deletion_requests(user_id)
  where status in ('requested','processing','manual_review');

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select on public.account_deletion_requests to authenticated;

drop policy if exists account_deletion_requests_read_own on public.account_deletion_requests;
create policy account_deletion_requests_read_own
  on public.account_deletion_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.request_account_deletion()
returns table(request_id uuid, status text, requested_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_claims jsonb := auth.jwt();
  v_auth_time_text text;
  v_auth_time bigint;
  v_now bigint := floor(extract(epoch from clock_timestamp()))::bigint;
  v_request public.account_deletion_requests%rowtype;
  v_last_request_at timestamptz;
begin
  if v_role <> 'authenticated' or v_user_id is null then
    raise exception using errcode='42501', message='An authenticated account is required';
  end if;

  v_auth_time_text := v_claims->>'auth_time';
  if v_auth_time_text is null or v_auth_time_text !~ '^[0-9]{1,12}$' then
    raise exception using errcode='42501', message='Recent authentication is required';
  end if;
  v_auth_time := v_auth_time_text::bigint;
  if v_auth_time > v_now + 30 or v_auth_time < v_now - 600 then
    raise exception using errcode='42501', message='Recent authentication is required';
  end if;

  -- Serialize duplicate submissions with the same account lock used by the
  -- write barrier and exam outbox fence.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 928374));

  select * into v_request
  from public.account_deletion_requests r
  where r.user_id = v_user_id
    and r.status in ('requested','processing','manual_review')
  order by r.requested_at desc
  limit 1
  for update;

  if not found then
    if exists (
      select 1 from public.account_deletion_lifecycle d
      where d.user_id = v_user_id and d.state = 'frozen'
    ) then
      raise exception using errcode='P0001',
        message='Account is already frozen; deletion requires operator recovery';
    end if;

    select max(r.requested_at) into v_last_request_at
    from public.account_deletion_requests r
    where r.user_id = v_user_id;

    if v_last_request_at is not null
       and v_last_request_at > clock_timestamp() - interval '1 hour' then
      raise exception using errcode='PZ001',
        message='A deletion request was submitted recently; wait before retrying';
    end if;

    insert into public.account_deletion_requests(user_id)
    values (v_user_id)
    returning * into v_request;
  end if;

  return query select v_request.request_id, v_request.status, v_request.requested_at;
end;
$fn$;

revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

comment on table public.account_deletion_requests is
  'User-visible deletion intent and status. Intake does not freeze or delete the account; staged worker release is a separate gate.';
comment on function public.request_account_deletion() is
  'Creates or returns one active deletion request after verifying the authenticated JWT auth_time is no more than ten minutes old.';
