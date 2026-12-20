\set ON_ERROR_STOP on

insert into auth.users(id) values
 ('60000000-0000-0000-0000-000000000001'),
 ('60000000-0000-0000-0000-000000000002'),
 ('60000000-0000-0000-0000-000000000003');

insert into public.teacher_tutorials
 (id,author_id,title,subject,blocks,status,version,verified_at,published_at)
values
 ('61000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','Private draft','Mathematics','[{"type":"text","value":"draft"}]','draft',1,null,null),
 ('61000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','Published lesson','Physics','[{"type":"text","value":"published"}]','published',2,null,now()),
 ('61000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000001','Submitted lesson','Computer Science','[{"type":"text","value":"submitted"}]','in_review',1,null,null),
 ('61000000-0000-0000-0000-000000000004','60000000-0000-0000-0000-000000000003','Other teacher lesson','Chemistry','[{"type":"text","value":"other"}]','published',1,null,now()),
 ('61000000-0000-0000-0000-000000000005','60000000-0000-0000-0000-000000000001','Verified held lesson','Biology','[{"type":"text","value":"verified"}]','verified',1,'2026-12-19 10:00:00+00',null);

insert into public.teacher_tutorial_reviews(id,tutorial_id,tutorial_version,reviewer_id,verdict,note)
values
 ('62000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000002',2,'60000000-0000-0000-0000-000000000002','verified','Review by B remains intact'),
 ('62000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000004',1,'60000000-0000-0000-0000-000000000001','verified','A personal reviewer note');

insert into storage.objects(bucket_id,name) values
 ('teacher-media','60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000001/draft.png'),
 ('teacher-media','60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000002/published.pdf'),
 ('teacher-media','60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000003/submitted.mp4'),
 ('teacher-media','60000000-0000-0000-0000-000000000001/unlinked/unknown.bin');

-- An authenticated author must not be able to exploit the internal deletion exception.
select set_config('request.jwt.claim.sub','60000000-0000-0000-0000-000000000001',false);
do $$
begin
  begin
    update public.teacher_tutorials
       set author_id = null, author_label = 'Former teacher', author_departed_at = now()
     where id = '61000000-0000-0000-0000-000000000002';
    raise exception 'Unauthorised attribution neutralization unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Unauthorised attribution neutralization unexpectedly succeeded' then raise; end if;
  end;
  begin
    update public.teacher_tutorials
       set author_label = 'Former teacher',
           author_departed_at = now(),
           author_deletion_review_status = 'manual_review'
     where id = '61000000-0000-0000-0000-000000000001';
    raise exception 'Author changed internal departure metadata unexpectedly';
  exception when others then
    if sqlerrm = 'Author changed internal departure metadata unexpectedly' then raise; end if;
  end;
end
$$;
select set_config('request.jwt.claim.sub','',false);

-- Deleting A retains published and submitted content, removes only drafts,
-- preserves review verdicts, redacts A's note, and queues exact media keys.
delete from auth.users where id='60000000-0000-0000-0000-000000000001';

-- A departure-held submitted or verified lesson cannot be published until a
-- different active reviewer records a fresh version-bound verification.
select set_config('request.jwt.claim.sub','60000000-0000-0000-0000-000000000002',false);
do $$
begin
  if public.publish_teacher_tutorial('61000000-0000-0000-0000-000000000005',1)
     or public.publish_teacher_tutorial('61000000-0000-0000-0000-000000000002',2) then
    raise exception 'Departure-held lesson bypassed the manual-review hold';
  end if;
  begin
    update public.teacher_tutorials
       set status='published', published_by='60000000-0000-0000-0000-000000000002', published_at=now()
     where id='61000000-0000-0000-0000-000000000005';
    raise exception 'Direct admin update bypassed the departure manual-review hold';
  exception when others then
    if sqlerrm = 'Direct admin update bypassed the departure manual-review hold' then raise; end if;
  end;
end
$$;
select public.review_teacher_tutorial('61000000-0000-0000-0000-000000000002',2,'verified',null);
select public.review_teacher_tutorial('61000000-0000-0000-0000-000000000003',1,'verified',null);
select public.review_teacher_tutorial('61000000-0000-0000-0000-000000000005',1,'verified',null);
select public.publish_teacher_tutorial('61000000-0000-0000-0000-000000000002',2);
select public.publish_teacher_tutorial('61000000-0000-0000-0000-000000000003',1);
select public.publish_teacher_tutorial('61000000-0000-0000-0000-000000000005',1);
select set_config('request.jwt.claim.sub','',false);

do $$
begin
  if exists (select 1 from public.teacher_tutorials where id='61000000-0000-0000-0000-000000000001') then
    raise exception 'Departing author draft was not removed';
  end if;

  if not exists (
    select 1 from public.teacher_tutorials
    where id='61000000-0000-0000-0000-000000000002'
      and author_id is null and author_label='Former teacher'
      and author_departed_at is not null
      and author_deletion_review_status='not_required'
      and status='published' and version=2
  ) then raise exception 'Published tutorial was not preserved with neutral attribution'; end if;

  if not exists (
    select 1 from public.teacher_tutorials
    where id='61000000-0000-0000-0000-000000000003'
      and author_id is null and author_label='Former teacher'
      and author_deletion_review_status='not_required'
      and status='published'
  ) then raise exception 'Submitted tutorial was not re-reviewed and safely published'; end if;

  if not exists (
    select 1 from public.teacher_tutorials
    where id='61000000-0000-0000-0000-000000000005'
      and author_id is null and author_deletion_review_status='not_required'
      and status='published'
      and verified_at='2026-12-19 10:00:00+00'::timestamptz
  ) then raise exception 'Previously verified tutorial bypassed or failed fresh review or lost its verification timestamp'; end if;

  if not exists (
    select 1 from public.teacher_tutorial_reviews
    where id='62000000-0000-0000-0000-000000000001'
      and reviewer_id='60000000-0000-0000-0000-000000000002'
      and verdict='verified' and note is null and note_redacted_at is not null
  ) then raise exception 'Unrelated review history was altered'; end if;

  if not exists (
    select 1 from public.teacher_tutorial_reviews
    where id='62000000-0000-0000-0000-000000000002'
      and reviewer_id is null and verdict='verified'
      and reviewer_label='Former reviewer' and reviewer_departed_at is not null
      and note is null and note_redacted_at is not null
  ) then raise exception 'Departing reviewer verdict was not retained or note not redacted'; end if;

  if not exists (
    select 1 from private.account_deletion_storage_cleanup
    where bucket_id='teacher-media'
      and object_name='60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000001/draft.png'
      and cleanup_status='pending' and tutorial_id='61000000-0000-0000-0000-000000000001'
  ) then raise exception 'Draft media exact key was not queued'; end if;

  if not exists (
    select 1 from private.account_deletion_storage_cleanup
    where object_name='60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000002/published.pdf'
      and cleanup_status='manual_review'
  ) or exists (
    select 1 from private.account_deletion_storage_cleanup
    where object_name='60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000002/published.pdf'
      and cleanup_status='pending'
  ) then raise exception 'Published media must be retained for review, not queued for deletion'; end if;

  if not exists (
    select 1 from private.account_deletion_storage_cleanup
    where object_name='60000000-0000-0000-0000-000000000001/61000000-0000-0000-0000-000000000003/submitted.mp4'
      and cleanup_status='manual_review'
  ) then raise exception 'Submitted media was not held for manual review'; end if;

  if not exists (
    select 1 from private.account_deletion_storage_cleanup
    where object_name='60000000-0000-0000-0000-000000000001/unlinked/unknown.bin'
      and cleanup_status='manual_review'
  ) then raise exception 'Unlinked media was not held for manual review'; end if;

  if (select count(*) from storage.objects where bucket_id='teacher-media' and name like '60000000-0000-0000-0000-000000000001/%') <> 4 then
    raise exception 'Migration must leave Storage objects untouched for the later exact-key cleanup worker';
  end if;
end
$$;

-- Deleting reviewer B must preserve C's tutorial and its verdict.
delete from auth.users where id='60000000-0000-0000-0000-000000000002';

do $$
begin
  if not exists (
    select 1 from public.teacher_tutorial_reviews
    where id='62000000-0000-0000-0000-000000000001'
      and tutorial_id='61000000-0000-0000-0000-000000000002'
      and reviewer_id is null and verdict='verified'
      and note is null and reviewer_label='Former reviewer'
  ) then raise exception 'Reviewer departure erased or failed to neutralize review history'; end if;
  if not exists (select 1 from public.teacher_tutorials where id='61000000-0000-0000-0000-000000000004') then
    raise exception 'Departing reviewer deleted another teacher tutorial'; end if;

  if not exists (
    select 1 from public.teacher_tutorials
    where id='61000000-0000-0000-0000-000000000002'
      and published_by is null
      and published_by_label='Former administrator'
      and published_by_departed_at is not null
  ) then raise exception 'Departing publisher attribution was not neutralized safely'; end if;
end
$$;

select 'account_deletion_teacher_tutorial_retention_contract: PASS' as result;
