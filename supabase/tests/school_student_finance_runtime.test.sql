-- Run after 20261228170000_restore_school_student_finance_runtime.sql.
begin;

insert into auth.users(id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004');
insert into public.profiles(id,display_name,username) values
  ('10000000-0000-4000-8000-000000000001','Admin','admin'),
  ('10000000-0000-4000-8000-000000000002','Learner A','learner-a'),
  ('10000000-0000-4000-8000-000000000003','Learner B','learner-b'),
  ('10000000-0000-4000-8000-000000000004','Staff Member','staff-member');

insert into public.platform_institutions(id,name,institution_type,country_code) values
  ('20000000-0000-4000-8000-000000000001','Alpha School','school','ZW'),
  ('20000000-0000-4000-8000-000000000002','Beta College','college','ZW');

insert into public.platform_institution_members(institution_id,user_id,membership_role,status) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','administrator','active'),
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','student','active'),
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','student','active'),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','student','inactive'),
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','staff','active');

insert into public.school_fee_ledger_entries(
  id,institution_id,learner_id,entry_type,amount_minor,currency_code,description,payment_status,created_by
) values
  ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','charge',10000,'USD','Tuition charge','not_applicable','10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','charge',5000,'USD','Other learner charge','not_applicable','10000000-0000-4000-8000-000000000001');

-- Test-only privileged assertion: inspect protected ledger/audit rows without
-- granting the authenticated test role direct table access.
create or replace function public.test_school_fee_payment_review(
  p_entry_id uuid, p_actor_id uuid, p_expected_status text, p_expected_action text
) returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
    from public.school_fee_ledger_entries e
    where e.id = p_entry_id
      and e.payment_status = p_expected_status
      and (
        (p_expected_status = 'confirmed' and e.confirmed_by = p_actor_id and e.confirmed_at is not null)
        or (p_expected_status = 'rejected' and e.confirmed_by is null and e.confirmed_at is null)
      )
  ) and exists (
    select 1
    from public.school_fee_ledger_audit a
    where a.entry_id = p_entry_id
      and a.actor_id = p_actor_id
      and a.action = p_expected_action
  );
$function$;
revoke all on function public.test_school_fee_payment_review(uuid,uuid,text,text) from public, anon;
grant execute on function public.test_school_fee_payment_review(uuid,uuid,text,text) to authenticated;

set local role authenticated;

do $$
declare
  v_student uuid := '10000000-0000-4000-8000-000000000002';
  v_admin uuid := '10000000-0000-4000-8000-000000000001';
  v_other uuid := '10000000-0000-4000-8000-000000000003';
  v_staff uuid := '10000000-0000-4000-8000-000000000004';
  v_institution uuid := '20000000-0000-4000-8000-000000000001';
  v_inactive_institution uuid := '20000000-0000-4000-8000-000000000002';
  v_count integer;
  v_id uuid;
  v_confirmed_payment uuid;
  v_rejected_payment uuid;
  v_status text;
  v_audit_count integer;
begin
  if not has_function_privilege('authenticated','public.list_my_school_student_institutions()','EXECUTE') then
    raise exception 'Authenticated role cannot execute student institution discovery';
  end if;
  if has_function_privilege('anon','public.list_my_school_student_institutions()','EXECUTE') then
    raise exception 'Anonymous role can execute student institution discovery';
  end if;

  perform set_config('request.jwt.claim.sub', v_student::text, true);
  select count(*) into v_count from public.list_my_school_student_institutions();
  if v_count <> 1 then raise exception 'Student discovery should return exactly one active student institution, got %', v_count; end if;
  if not exists (select 1 from public.list_my_school_student_institutions() where institution_id=v_institution) then
    raise exception 'Student discovery omitted the active institution';
  end if;
  if exists (select 1 from public.list_my_school_student_institutions() where institution_id=v_inactive_institution) then
    raise exception 'Student discovery returned an inactive membership';
  end if;

  select count(*) into v_count from public.get_school_fee_ledger(v_institution, v_student);
  if v_count <> 1 then raise exception 'Student ledger should return only the caller''s row, got %', v_count; end if;

  begin
    perform count(*) from public.get_school_fee_ledger(v_inactive_institution, v_student);
    raise exception 'Student was able to read a ledger in an institution without an active membership';
  exception when insufficient_privilege then null;
  end;

  begin
    perform count(*) from public.get_school_fee_ledger(v_institution, v_other);
    raise exception 'Student was able to read another learner''s ledger';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.school_fee_ledger_entries(
      institution_id,learner_id,entry_type,amount_minor,currency_code,description,payment_status,created_by
    ) values(v_institution,v_student,'charge',100,'USD','Forbidden direct write','not_applicable',v_student);
    raise exception 'Authenticated client bypassed the finance RPC with a direct table write';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.create_school_fee_charge(v_institution,v_student,100,'USD','Student must not create charges',null,now());
    raise exception 'Student was able to create an institution charge';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select count(*) into v_count from public.list_my_school_student_institutions();
  if v_count <> 0 then raise exception 'Administrator must not be returned as a student membership'; end if;
  select count(*) into v_count from public.get_school_fee_ledger(v_institution, null);
  if v_count <> 2 then raise exception 'Administrator should see both institution ledger rows, got %', v_count; end if;
  v_id := public.create_school_fee_charge(v_institution,v_student,2500,'USD','Admin-created test charge',null,now());
  if v_id is null then raise exception 'Authorized administrator charge creation failed'; end if;

  v_confirmed_payment := public.report_school_fee_payment(
    v_institution,v_student,1200,'USD','Confirm-path test payment',null,now()
  );
  perform public.review_school_fee_payment(v_institution,v_confirmed_payment,'confirm');
  if not public.test_school_fee_payment_review(
    v_confirmed_payment,v_admin,'confirmed','confirmed_payment'
  ) then raise exception 'Confirmed payment state, reviewer metadata, or audit event is incorrect'; end if;

  v_rejected_payment := public.report_school_fee_payment(
    v_institution,v_student,800,'USD','Reject-path test payment',null,now()
  );
  perform public.review_school_fee_payment(v_institution,v_rejected_payment,'reject');
  if not public.test_school_fee_payment_review(
    v_rejected_payment,v_admin,'rejected','rejected_payment'
  ) then raise exception 'Rejected payment state, confirmation metadata, or audit event is incorrect'; end if;


  -- Staff is tested independently from administrator: same institution-level
  -- finance permissions, but staff is not a student discovery result.
  perform set_config('request.jwt.claim.sub', v_staff::text, true);
  select count(*) into v_count from public.list_my_school_student_institutions();
  if v_count <> 0 then raise exception 'Staff must not be returned as a student membership'; end if;
  select count(*) into v_count from public.get_school_fee_ledger(v_institution, null);
  if v_count <> 2 then raise exception 'Staff should see both institution ledger rows, got %', v_count; end if;
  v_id := public.create_school_fee_charge(v_institution,v_student,1750,'USD','Staff-created test charge',null,now());
  if v_id is null then raise exception 'Authorized staff charge creation failed'; end if;

  v_confirmed_payment := public.report_school_fee_payment(
    v_institution,v_student,650,'USD','Staff confirm-path test payment',null,now()
  );
  perform public.review_school_fee_payment(v_institution,v_confirmed_payment,'confirm');
  if not public.test_school_fee_payment_review(
    v_confirmed_payment,v_staff,'confirmed','confirmed_payment'
  ) then raise exception 'Staff payment review state, reviewer metadata, or audit event is incorrect'; end if;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  select count(*) into v_count from public.list_my_school_student_institutions();
  if v_count <> 1 then raise exception 'Second learner should see only their own active institution'; end if;

  perform set_config('request.jwt.claim.sub', '', true);
  select count(*) into v_count from public.list_my_school_student_institutions();
  if v_count <> 0 then raise exception 'Unauthenticated context must not discover student institutions'; end if;
end
$$;

rollback;
