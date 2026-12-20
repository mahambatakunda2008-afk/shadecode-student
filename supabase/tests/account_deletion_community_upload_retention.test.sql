\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('30000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002'),
 ('30000000-0000-0000-0000-000000000003');
insert into public.syllabi(id) values ('ZIMSEC-ICT');
insert into public.past_papers(id) values ('40000000-0000-0000-0000-000000000001');

insert into public.community_uploads
 (id,contributor_id,upload_type,syllabus_id,level,session,year,paper_number,variant,kind,file_path,status,resulting_paper_id)
values
 ('50000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','paper','ZIMSEC-ICT','O-Level','November',2026,1,1,'qp','30000000-0000-0000-0000-000000000001/pending.pdf','pending',null),
 ('50000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','paper','ZIMSEC-ICT','O-Level','June',2025,2,1,'qp','past-papers/approved-shared.pdf','approved','40000000-0000-0000-0000-000000000001'),
 ('50000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000002','paper','ZIMSEC-ICT','O-Level','November',2024,1,1,'qp','30000000-0000-0000-0000-000000000002/other-user.pdf','pending',null),
 ('50000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000003','paper','ZIMSEC-ICT','O-Level','November',2023,1,1,'qp','past-papers/other-approved.pdf','approved',null);

delete from auth.users where id='30000000-0000-0000-0000-000000000001';

do $$
begin
 if not exists (
   select 1 from public.community_uploads
   where id='50000000-0000-0000-0000-000000000001'
     and contributor_id is null
     and contributor_label='Former community contributor'
     and contributor_departed_at is not null
     and status='rejected'
     and storage_cleanup_status='pending'
     and storage_cleanup_bucket='community-uploads-pending'
     and cleanup_reason like 'Unpublished contribution quarantined%'
     and file_path='30000000-0000-0000-0000-000000000001/pending.pdf'
 ) then raise exception 'pending contribution was not quarantined for exact-key cleanup'; end if;

 if not exists (
   select 1 from public.community_uploads
   where id='50000000-0000-0000-0000-000000000002'
     and contributor_id is null
     and contributor_label='Former community contributor'
     and status='approved'
     and storage_cleanup_status='not_required'
     and resulting_paper_id='40000000-0000-0000-0000-000000000001'
 ) then raise exception 'approved shared contribution was not retained'; end if;

 if not exists (
   select 1 from public.community_uploads
   where id='50000000-0000-0000-0000-000000000003'
     and contributor_id='30000000-0000-0000-0000-000000000002'
     and status='pending'
 ) then raise exception 'unrelated contributor record was changed'; end if;

 if not exists (
   select 1 from public.community_uploads
   where id='50000000-0000-0000-0000-000000000004'
     and contributor_id='30000000-0000-0000-0000-000000000003'
     and status='approved'
 ) then raise exception 'unrelated approved resource was changed'; end if;
end $$;

select 'account_deletion_community_upload_retention_contract: PASS' as result;
