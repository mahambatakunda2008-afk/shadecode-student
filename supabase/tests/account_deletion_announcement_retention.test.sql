\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000003'),
 ('10000000-0000-0000-0000-000000000004');

insert into public.school_announcements
 (id,institution_id,group_id,author_id,title,body)
values
 ('20000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001',null,'10000000-0000-0000-0000-000000000001','School closure','School closed tomorrow.'),
 ('20000000-0000-0000-0000-000000000002','90000000-0000-0000-0000-000000000001',null,'10000000-0000-0000-0000-000000000003','Exam timetable','The timetable is available.');

insert into public.school_announcement_recipients(announcement_id,user_id)
values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004');

-- Deleting author A retains the published announcement and B/C recipient history.
delete from auth.users where id='10000000-0000-0000-0000-000000000001';
do $$
begin
 if not exists (
   select 1 from public.school_announcements
   where id='20000000-0000-0000-0000-000000000001'
     and author_id is null
     and author_label='Former school staff'
     and author_departed_at is not null
     and title='School closure'
     and body='School closed tomorrow.'
 ) then
   raise exception 'authored announcement was not retained with neutral attribution';
 end if;
 if (select count(*) from public.school_announcement_recipients where announcement_id='20000000-0000-0000-0000-000000000001')<>2 then
   raise exception 'author departure removed other recipients';
 end if;
 if not exists(select 1 from public.school_announcement_recipients where announcement_id='20000000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000002') then
   raise exception 'recipient B history was lost';
 end if;
 if not exists(select 1 from public.school_announcements where id='20000000-0000-0000-0000-000000000002' and author_id='10000000-0000-0000-0000-000000000003') then
   raise exception 'unrelated announcement was altered';
 end if;
end $$;

-- Deleting recipient B removes only B's own delivery snapshot.
delete from auth.users where id='10000000-0000-0000-0000-000000000002';
do $$
begin
 if (select count(*) from public.school_announcements where id='20000000-0000-0000-0000-000000000001')<>1 then
   raise exception 'recipient departure deleted shared announcement';
 end if;
 if exists(select 1 from public.school_announcement_recipients where user_id='10000000-0000-0000-0000-000000000002') then
   raise exception 'departed recipient row remains';
 end if;
 if not exists(select 1 from public.school_announcement_recipients where announcement_id='20000000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000003') then
   raise exception 'other recipient C was removed';
 end if;
end $$;

select 'account_deletion_announcement_retention_contract: PASS' as result;
