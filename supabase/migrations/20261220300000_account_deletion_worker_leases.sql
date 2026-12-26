-- Durable, leased deletion-request triage queue.
-- This is a non-destructive worker foundation: requests are held for manual
-- review until the complete ownership manifest and deletion executor are
-- independently verified and explicitly enabled.

alter table public.account_deletion_requests
  add column if not exists claim_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists attempts integer not null default 0,
  add column if not exists review_reason text;

create index if not exists account_deletion_requests_claim_idx
  on public.account_deletion_requests(status, lease_expires_at, requested_at)
  where status in ('requested','processing');

create or replace function public.claim_account_deletion_requests(p_limit integer default 10)
returns table(request_id uuid,user_id uuid,claim_token uuid,attempts integer)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $fn$
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception using errcode='42501', message='Service role required';
  end if;

  return query
  with candidates as (
    select r.request_id
    from public.account_deletion_requests r
    where r.status='requested'
       or (r.status='processing' and r.lease_expires_at < clock_timestamp())
    order by r.requested_at
    for update skip locked
    limit greatest(1,least(coalesce(p_limit,10),25))
  ), claimed as (
    update public.account_deletion_requests r
    set status='processing',
        claim_token=gen_random_uuid(),
        lease_expires_at=clock_timestamp()+interval '5 minutes',
        attempts=r.attempts+1,
        updated_at=clock_timestamp(),
        review_reason=null
    from candidates c
    where r.request_id=c.request_id
    returning r.request_id,r.user_id,r.claim_token,r.attempts
  )
  select * from claimed;
end;
$fn$;

create or replace function public.hold_account_deletion_for_review(
  p_request_id uuid,
  p_claim_token uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $fn$
declare
  v_updated integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception using errcode='42501', message='Service role required';
  end if;
  if p_request_id is null or p_claim_token is null
     or nullif(btrim(p_reason),'') is null then
    raise exception 'Request, claim token and review reason are required';
  end if;

  update public.account_deletion_requests
  set status='manual_review',
      claim_token=null,
      lease_expires_at=null,
      review_reason=left(btrim(p_reason),500),
      updated_at=clock_timestamp()
  where request_id=p_request_id
    and status='processing'
    and claim_token=p_claim_token
    and lease_expires_at > clock_timestamp();

  get diagnostics v_updated = row_count;
  return v_updated=1;
end;
$fn$;

revoke all on function public.claim_account_deletion_requests(integer) from public, anon, authenticated;
revoke all on function public.hold_account_deletion_for_review(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.claim_account_deletion_requests(integer) to service_role;
grant execute on function public.hold_account_deletion_for_review(uuid,uuid,text) to service_role;

comment on function public.claim_account_deletion_requests(integer) is
  'Claims pending deletion requests with five-minute leases. Service-role only; does not freeze or erase accounts.';
comment on function public.hold_account_deletion_for_review(uuid,uuid,text) is
  'Moves a correctly leased request to manual review. This is the only enabled worker outcome until deletion execution is approved.';
