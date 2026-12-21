\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('70000000-0000-0000-0000-000000000001'),
 ('70000000-0000-0000-0000-000000000002'),
 ('70000000-0000-0000-0000-000000000003'),
 ('70000000-0000-0000-0000-000000000004');

insert into public.platform_institutions(id) values
 ('71000000-0000-0000-0000-000000000001'),
 ('71000000-0000-0000-0000-000000000002');
insert into public.platform_groups(id,institution_id) values
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001'),
 ('72000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000002');

insert into public.platform_institution_members(institution_id,user_id,membership_role,status) values
 ('71000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','teacher','active'),
 ('71000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000002','learner','active'),
 ('71000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000003','teacher','active');
insert into public.platform_group_members(group_id,user_id,membership_role,status) values
 ('72000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','teacher','active'),
 ('72000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000002','learner','active'),
 ('72000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000003','teacher','active');

insert into public.platform_user_relationships(id,subject_user_id,related_user_id,relationship_type,status,created_by,approved_by) values
 ('73000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000002','teacher_learner','active','70000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000002'),
 ('73000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000003','70000000-0000-0000-0000-000000000004','teacher_learner','active','70000000-0000-0000-0000-000000000003','70000000-0000-0000-0000-000000000004');

delete from auth.users where id='70000000-0000-0000-0000-000000000001';

do $$
begin
  if exists(select 1 from public.platform_institution_members where user_id='70000000-0000-0000-0000-000000000001') then
    raise exception 'departing user institution membership remains';
  end if;
  if not exists(select 1 from public.platform_institution_members where institution_id='71000000-0000-0000-0000-000000000001' and user_id='70000000-0000-0000-0000-000000000002') then
    raise exception 'other member institution access was removed';
  end if;
  if not exists(select 1 from public.platform_institutions where id='71000000-0000-0000-0000-000000000001') then
    raise exception 'shared institution was deleted';
  end if;
  if not exists(select 1 from public.platform_groups where id='72000000-0000-0000-0000-000000000001') then
    raise exception 'shared group was deleted';
  end if;
  if not exists(select 1 from public.platform_group_members where group_id='72000000-0000-0000-0000-000000000001' and user_id='70000000-0000-0000-0000-000000000002') then
    raise exception 'other member group access was removed';
  end if;
  if exists(select 1 from public.platform_user_relationships where id='73000000-0000-0000-0000-000000000001') then
    raise exception 'relationship involving departing user remains';
  end if;
  if not exists(select 1 from public.platform_user_relationships where id='73000000-0000-0000-0000-000000000002' and subject_user_id='70000000-0000-0000-0000-000000000003' and related_user_id='70000000-0000-0000-0000-000000000004') then
    raise exception 'unrelated C-to-D relationship was removed';
  end if;
  if (select created_by from public.platform_user_relationships where id='73000000-0000-0000-0000-000000000002') <> '70000000-0000-0000-0000-000000000003' then
    raise exception 'unrelated relationship creator attribution changed';
  end if;
end
$$;

select 'account_deletion_membership_relationship_retention_contract: PASS' as result;
