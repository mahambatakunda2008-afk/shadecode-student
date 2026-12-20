\\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('30000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002'),
 ('30000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000004');

-- A assigned a role to B. C independently assigned a role to D.
insert into public.user_roles(id,user_id,role_id,assigned_by) values
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000003'),
 ('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000004','50000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000003');

delete from auth.users where id='30000000-0000-0000-0000-000000000001';

do $$
begin
 if not exists (
   select 1 from public.user_roles
   where id='40000000-0000-0000-0000-000000000001'
     and user_id='30000000-0000-0000-0000-000000000002'
     and assigned_by is null
     and assigned_by_label='Former administrator'
     and assigned_by_departed_at is not null
 ) then raise exception 'B role grant or neutral assigner history was not preserved'; end if;
 if exists(select 1 from public.user_roles where id='40000000-0000-0000-0000-000000000002') then
   raise exception 'departing A own role grant was not removed'; end if;
 if not exists (
   select 1 from public.user_roles
   where id='40000000-0000-0000-0000-000000000003'
     and user_id='30000000-0000-0000-0000-000000000004'
     and assigned_by='30000000-0000-0000-0000-000000000003'
 ) then raise exception 'unrelated C-to-D role grant was altered'; end if;
end $$;

select 'account_deletion_role_assignment_retention_contract: PASS' as result;
