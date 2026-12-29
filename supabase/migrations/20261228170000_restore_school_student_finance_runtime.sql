-- Forward-only restoration for the student Finance Desk.
-- The original school fee ledger migration exists in source history but is absent
-- from the connected production project's applied migration ledger. Reapply its
-- idempotent table/function contract after the latest applied migration, then add
-- the student institution-discovery RPC consumed by /api/school/finance/my-ledger.
-- SCS school fee ledger v1.
-- This records school charges and payment evidence; it does not process or settle funds.
create table if not exists public.school_fee_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.platform_institutions(id) on delete cascade,
  learner_id uuid not null references auth.users(id) on delete restrict,
  entry_type text not null check (entry_type in ('charge','payment','adjustment')),
  amount_minor bigint not null check (amount_minor > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  description text not null check (char_length(btrim(description)) between 1 and 240),
  reference text check (reference is null or char_length(reference) <= 120),
  payment_status text not null default 'not_applicable'
    check (payment_status in ('not_applicable','reported','confirmed','rejected')),
  effective_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  confirmed_by uuid references auth.users(id) on delete restrict,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint school_fee_entry_payment_state_check check (
    (entry_type = 'payment' and payment_status in ('reported','confirmed','rejected'))
    or (entry_type <> 'payment' and payment_status = 'not_applicable')
  ),
  constraint school_fee_entry_confirmation_check check (
    (payment_status = 'confirmed' and confirmed_by is not null and confirmed_at is not null)
    or (payment_status <> 'confirmed' and confirmed_by is null and confirmed_at is null)
  )
);
create index if not exists school_fee_ledger_institution_learner_idx
  on public.school_fee_ledger_entries(institution_id, learner_id, effective_at desc);
create index if not exists school_fee_ledger_payment_review_idx
  on public.school_fee_ledger_entries(institution_id, created_at desc)
  where entry_type = 'payment' and payment_status = 'reported';

create table if not exists public.school_fee_ledger_audit (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.school_fee_ledger_entries(id) on delete cascade,
  institution_id uuid not null references public.platform_institutions(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('created_charge','reported_payment','confirmed_payment','rejected_payment')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists school_fee_ledger_audit_entry_idx
  on public.school_fee_ledger_audit(entry_id, created_at);

alter table public.school_fee_ledger_entries enable row level security;
alter table public.school_fee_ledger_audit enable row level security;
revoke all on public.school_fee_ledger_entries, public.school_fee_ledger_audit from anon, authenticated;

create or replace function public.create_school_fee_charge(
  p_institution_id uuid, p_learner_id uuid, p_amount_minor bigint,
  p_currency_code text, p_description text, p_reference text default null,
  p_effective_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_actor uuid := auth.uid(); v_id uuid; v_currency text := upper(btrim(coalesce(p_currency_code,'')));
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=v_actor and status='active'
      and membership_role in ('administrator','staff')) then
    raise exception 'Active institution administrator or staff access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=p_learner_id and status='active'
      and membership_role='student') then
    raise exception 'Learner must be an active student in this institution' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'Amount must be positive minor units' using errcode = '22023'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'Currency code must contain three letters' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_description,''))) not between 1 and 240 then raise exception 'Description must contain 1 to 240 characters' using errcode = '22023'; end if;
  insert into public.school_fee_ledger_entries(institution_id,learner_id,entry_type,amount_minor,currency_code,description,reference,payment_status,effective_at,created_by)
  values(p_institution_id,p_learner_id,'charge',p_amount_minor,v_currency,btrim(p_description),nullif(btrim(coalesce(p_reference,'')),''),'not_applicable',coalesce(p_effective_at,now()),v_actor)
  returning id into v_id;
  insert into public.school_fee_ledger_audit(entry_id,institution_id,actor_id,action,details)
  values(v_id,p_institution_id,v_actor,'created_charge',jsonb_build_object('amount_minor',p_amount_minor,'currency_code',v_currency));
  return v_id;
end;
$function$;

create or replace function public.report_school_fee_payment(
  p_institution_id uuid, p_learner_id uuid, p_amount_minor bigint,
  p_currency_code text, p_description text default 'Payment reported',
  p_reference text default null, p_effective_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_actor uuid := auth.uid(); v_id uuid; v_currency text := upper(btrim(coalesce(p_currency_code,'')));
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=v_actor and status='active'
      and membership_role in ('administrator','staff')) then
    raise exception 'Active institution administrator or staff access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=p_learner_id and status='active'
      and membership_role='student') then
    raise exception 'Learner must be an active student in this institution' using errcode = '22023';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'Amount must be positive minor units' using errcode = '22023'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'Currency code must contain three letters' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_description,''))) not between 1 and 240 then raise exception 'Description must contain 1 to 240 characters' using errcode = '22023'; end if;
  insert into public.school_fee_ledger_entries(institution_id,learner_id,entry_type,amount_minor,currency_code,description,reference,payment_status,effective_at,created_by)
  values(p_institution_id,p_learner_id,'payment',p_amount_minor,v_currency,btrim(p_description),nullif(btrim(coalesce(p_reference,'')),''),'reported',coalesce(p_effective_at,now()),v_actor)
  returning id into v_id;
  insert into public.school_fee_ledger_audit(entry_id,institution_id,actor_id,action,details)
  values(v_id,p_institution_id,v_actor,'reported_payment',jsonb_build_object('amount_minor',p_amount_minor,'currency_code',v_currency,'settlement_confirmed',false));
  return v_id;
end;
$function$;

create or replace function public.review_school_fee_payment(
  p_institution_id uuid, p_entry_id uuid, p_decision text
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_actor uuid := auth.uid(); v_entry public.school_fee_ledger_entries%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_decision is null or p_decision not in ('confirm','reject') then raise exception 'Decision must be confirm or reject' using errcode = '22023'; end if;
  if not exists (select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=v_actor and status='active'
      and membership_role in ('administrator','staff')) then
    raise exception 'Active institution administrator or staff access required' using errcode = '42501';
  end if;
  select * into v_entry from public.school_fee_ledger_entries
    where id=p_entry_id and institution_id=p_institution_id and entry_type='payment'
    for update;
  if not found then raise exception 'Payment record not found' using errcode = 'P0002'; end if;
  if v_entry.payment_status <> 'reported' then raise exception 'Only reported payments can be reviewed' using errcode = '22023'; end if;
  update public.school_fee_ledger_entries
    set payment_status=case when p_decision='confirm' then 'confirmed' else 'rejected' end,
        confirmed_by=case when p_decision='confirm' then v_actor else null end,
        confirmed_at=case when p_decision='confirm' then now() else null end
    where id=p_entry_id;
  insert into public.school_fee_ledger_audit(entry_id,institution_id,actor_id,action,details)
  values(p_entry_id,p_institution_id,v_actor,
    case when p_decision='confirm' then 'confirmed_payment' else 'rejected_payment' end,
    jsonb_build_object('previous_status','reported','new_status',case when p_decision='confirm' then 'confirmed' else 'rejected' end));
end;
$function$;

create or replace function public.get_school_fee_ledger(
  p_institution_id uuid, p_learner_id uuid default null
) returns table (
  id uuid, learner_id uuid, learner_name text, entry_type text, amount_minor bigint,
  currency_code text, description text, reference text, payment_status text,
  effective_at timestamptz, created_at timestamptz, confirmed_at timestamptz
)
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare v_actor uuid := auth.uid(); v_is_admin boolean;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select exists(select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=v_actor and status='active'
      and membership_role in ('administrator','staff')) into v_is_admin;
  if not v_is_admin and not exists(select 1 from public.platform_institution_members
    where institution_id=p_institution_id and user_id=v_actor and status='active'
      and membership_role='student' and user_id=coalesce(p_learner_id,v_actor)) then
    raise exception 'Institution finance access denied' using errcode = '42501';
  end if;
  if not v_is_admin and p_learner_id is not null and p_learner_id <> v_actor then
    raise exception 'Learners can only view their own fee ledger' using errcode = '42501';
  end if;
  return query
  select e.id,e.learner_id,
    coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.username),''),'Learner'),
    e.entry_type,e.amount_minor,e.currency_code,e.description,e.reference,e.payment_status,
    e.effective_at,e.created_at,e.confirmed_at
  from public.school_fee_ledger_entries e
  left join public.profiles p on p.id=e.learner_id
  where e.institution_id=p_institution_id
    and (v_is_admin or e.learner_id=v_actor)
    and (p_learner_id is null or e.learner_id=p_learner_id)
  order by e.effective_at desc,e.created_at desc;
end;
$function$;

revoke all on function public.create_school_fee_charge(uuid,uuid,bigint,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.report_school_fee_payment(uuid,uuid,bigint,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.review_school_fee_payment(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.get_school_fee_ledger(uuid,uuid) from public,anon,authenticated;
grant execute on function public.create_school_fee_charge(uuid,uuid,bigint,text,text,text,timestamptz) to authenticated;
grant execute on function public.report_school_fee_payment(uuid,uuid,bigint,text,text,text,timestamptz) to authenticated;
grant execute on function public.review_school_fee_payment(uuid,uuid,text) to authenticated;
grant execute on function public.get_school_fee_ledger(uuid,uuid) to authenticated;


-- Return only the authenticated learner's active student memberships.
create or replace function public.list_my_school_student_institutions()
returns table (
  institution_id uuid,
  institution_name text,
  institution_type text,
  country_code text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select i.id, i.name::text, i.institution_type::text, i.country_code::text
  from public.platform_institution_members im
  join public.platform_institutions i on i.id = im.institution_id
  where auth.uid() is not null
    and im.user_id = auth.uid()
    and im.status = 'active'
    and im.membership_role = 'student'
  order by i.name;
$function$;

revoke all on function public.list_my_school_student_institutions() from public, anon, authenticated;
grant execute on function public.list_my_school_student_institutions() to authenticated;
