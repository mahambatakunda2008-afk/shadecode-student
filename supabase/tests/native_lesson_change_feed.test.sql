-- Run after the native lesson change-feed migration in an isolated database.
-- Covers inserts, updates, deletion tombstones, cursor paging, and RLS isolation.
begin;
do $$
declare
  v_user uuid := gen_random_uuid();
  v_other_user uuid := gen_random_uuid();
  v_subject uuid := gen_random_uuid();
  v_other_subject uuid := gen_random_uuid();
  v_second_subject uuid := gen_random_uuid();
  v_page_subject uuid := gen_random_uuid();
  v_stale_subject uuid := gen_random_uuid();
  v_stale_lesson uuid := gen_random_uuid();
  v_page_revision bigint;
  v_page_count integer;
  v_page_lesson uuid;
  v_lesson uuid := gen_random_uuid();
  v_service_lesson uuid := gen_random_uuid();
  v_revision bigint := 0;
  v_count integer;
  v_deleted boolean;
  v_payload jsonb;
  v_manifest_topics integer;
  v_manifest_lessons bigint;
  v_manifest_bytes bigint;
  v_stale_count integer;
  v_stale_deleted boolean;
  v_stale_payload_count integer;
begin
  -- TRUNCATE bypasses row-level DELETE triggers and would skip offline tombstones.
  -- API-facing roles must never be able to truncate the lesson source table.
  if has_table_privilege('anon','public.learn_lessons','TRUNCATE')
     or has_table_privilege('authenticated','public.learn_lessons','TRUNCATE')
     or has_table_privilege('service_role','public.learn_lessons','TRUNCATE') then
    raise exception 'An API-facing role can truncate lessons and bypass change-feed tombstones';
  end if;

  -- The change-feed is trigger-owned: learners may read through RLS but no API role may mutate it.
  if has_table_privilege('anon','public.native_lesson_changes','SELECT')
     or has_table_privilege('service_role','public.native_lesson_changes','SELECT')
     or not has_table_privilege('authenticated','public.native_lesson_changes','SELECT') then
    raise exception 'Native lesson change-feed read privileges do not match the learner-only contract';
  end if;
  if has_table_privilege('anon','public.native_lesson_changes','INSERT')
     or has_table_privilege('anon','public.native_lesson_changes','UPDATE')
     or has_table_privilege('anon','public.native_lesson_changes','DELETE')
     or has_table_privilege('anon','public.native_lesson_changes','TRUNCATE')
     or has_table_privilege('authenticated','public.native_lesson_changes','INSERT')
     or has_table_privilege('authenticated','public.native_lesson_changes','UPDATE')
     or has_table_privilege('authenticated','public.native_lesson_changes','DELETE')
     or has_table_privilege('authenticated','public.native_lesson_changes','TRUNCATE')
     or has_table_privilege('service_role','public.native_lesson_changes','INSERT')
     or has_table_privilege('service_role','public.native_lesson_changes','UPDATE')
     or has_table_privilege('service_role','public.native_lesson_changes','DELETE')
     or has_table_privilege('service_role','public.native_lesson_changes','TRUNCATE') then
    raise exception 'An API-facing role can mutate or truncate the trigger-owned lesson change-feed';
  end if;
  if has_sequence_privilege('anon','public.native_lesson_changes_revision_seq','USAGE')
     or has_sequence_privilege('authenticated','public.native_lesson_changes_revision_seq','USAGE')
     or has_sequence_privilege('service_role','public.native_lesson_changes_revision_seq','USAGE') then
    raise exception 'An API-facing role can advance the protected lesson change-feed sequence';
  end if;

  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
  values
    (v_user,'authenticated','authenticated','lesson-feed-'||v_user::text||'@example.invalid','',now(),now(),now()),
    (v_other_user,'authenticated','authenticated','lesson-feed-'||v_other_user::text||'@example.invalid','',now(),now(),now());
  insert into public.subjects(id,user_id,name) values
    (v_subject,v_user,'Feed subject'),
    (v_second_subject,v_user,'Second feed subject'),
    (v_page_subject,v_user,'Pagination feed subject'),
    (v_stale_subject,v_user,'Stale event feed subject'),
    (v_other_subject,v_other_user,'Other learner subject');
  -- Seed another learner's event before switching to the authenticated test role.
  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values(gen_random_uuid(),v_other_user,v_other_subject,'Private topic','Private title','Private','easy',0,'[]'::jsonb);

  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.learn_lessons'::regclass
      and tgname = 'learn_lessons_record_native_change'
      and tgenabled <> 'D'
  ) then
    raise exception 'Native lesson change-feed trigger is missing or disabled';
  end if;

  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values(v_lesson,v_user,v_subject,'Topic','Original title','Description','easy',0,'[{"type":"text","content":"Original"}]'::jsonb);

  select count(*), max(revision) into v_count,v_revision
  from public.get_native_lesson_changes(v_subject,0,100);
  if v_count <> 1 or v_revision is null then
    raise exception 'Insert was not recorded in the change feed';
  end if;

  update public.learn_lessons set title='Updated title'
  where id=v_lesson and user_id=v_user;
  select count(*) into v_count
  from public.get_native_lesson_changes(v_subject,v_revision,100);
  if v_count <> 1 then raise exception 'Update was not recorded after the cursor'; end if;

  select lesson into v_payload
  from public.get_native_lesson_changes(v_subject,v_revision,100);
  if v_payload->>'title' <> 'Updated title' then
    raise exception 'Change feed did not return the latest lesson representation';
  end if;
  if v_payload ? 'user_id' then
    raise exception 'Change feed included an unnecessary ownership field';
  end if;

  -- Progress-only writes are used by the authenticated sync mutation path and
  -- must advance the same feed even though lesson content is unchanged.
  select max(revision) into v_revision
  from public.get_native_lesson_changes(v_subject,0,100);
  update public.learn_lessons set progress=42
  where id=v_lesson and user_id=v_user;
  select count(*), max(revision), (array_agg(lesson))[1]
    into v_count, v_revision, v_payload
  from public.get_native_lesson_changes(v_subject,v_revision,100);
  if v_count <> 1 or v_payload->>'progress' <> '42' then
    raise exception 'Progress-only lesson mutation was not recorded in the change feed';
  end if;

  select count(*), coalesce(sum(lesson_count),0), coalesce(sum(estimated_bytes),0)
    into v_manifest_topics, v_manifest_lessons, v_manifest_bytes
  from public.get_native_lesson_topic_manifest(v_subject, 501);
  if v_manifest_topics <> 1 or v_manifest_lessons <> 1 or v_manifest_bytes <= 0 then
    raise exception 'Compact topic manifest did not return expected count and byte estimate';
  end if;
  if exists (select 1 from public.get_native_lesson_topic_manifest(v_other_subject, 501)) then
    raise exception 'Compact topic manifest exposed another learner catalogue';
  end if;

  select max(revision) into v_revision
  from public.get_native_lesson_changes(v_subject,0,100);
  delete from public.learn_lessons where id=v_lesson and user_id=v_user;

  select count(*), bool_and(deleted) into v_count,v_deleted
  from public.get_native_lesson_changes(v_subject,v_revision,100);
  if v_count <> 1 or v_deleted is distinct from true then
    raise exception 'Delete tombstone was not recorded';
  end if;

  -- Moving a lesson between subjects must create a tombstone in the old
  -- subject and an upsert in the new subject in the same transaction.
  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values(gen_random_uuid(),v_user,v_subject,'Move topic','Before move','Description','easy',0,'[{"type":"text","content":"Readable before move"}]'::jsonb)
  returning id into v_lesson;
  update public.learn_lessons set subject_id=v_second_subject where id=v_lesson;
  select deleted into v_deleted
  from public.get_native_lesson_changes(v_subject,0,100)
  where lesson_id=v_lesson order by revision desc limit 1;
  if v_deleted is distinct from true then
    raise exception 'Subject reassignment did not tombstone the old subject entry';
  end if;
  select lesson into v_payload
  from public.get_native_lesson_changes(v_second_subject,0,100)
  where lesson_id=v_lesson order by revision desc limit 1;
  if v_payload->>'subject_id' <> v_second_subject::text then
    raise exception 'Subject reassignment did not publish the new subject entry';
  end if;

  -- If a lesson is changed and then deleted before the device downloads,
  -- every historical upsert must be consumable as a tombstone, not a NULL payload.
  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values(v_stale_lesson,v_user,v_stale_subject,'Stale topic','Before delete','Description','easy',0,'[{"type":"text","content":"Readable before deletion"}]'::jsonb);
  update public.learn_lessons set title='Updated before deletion' where id=v_stale_lesson;
  delete from public.learn_lessons where id=v_stale_lesson;
  select count(*), bool_and(deleted), count(lesson)
    into v_stale_count, v_stale_deleted, v_stale_payload_count
  from public.get_native_lesson_changes(v_stale_subject,0,100)
  where lesson_id=v_stale_lesson;
  if v_stale_count <> 3 or v_stale_deleted is distinct from true or v_stale_payload_count <> 0 then
    raise exception 'Historical lesson changes after deletion were not returned as consumable tombstones';
  end if;

  -- A one-row page limit must advance a stable, strictly increasing cursor
  -- without skipping or repeating events across successive requests.
  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values
    (gen_random_uuid(),v_user,v_page_subject,'Page topic','Page one','Description','easy',0,'[]'::jsonb),
    (gen_random_uuid(),v_user,v_page_subject,'Page topic','Page two','Description','easy',0,'[]'::jsonb),
    (gen_random_uuid(),v_user,v_page_subject,'Page topic','Page three','Description','easy',0,'[]'::jsonb);

  select count(*), max(revision), (array_agg(lesson_id order by revision))[1]
    into v_page_count, v_page_revision, v_page_lesson
  from public.get_native_lesson_changes(v_page_subject,0,1);
  if v_page_count <> 1 or v_page_revision is null or v_page_lesson is null then
    raise exception 'First bounded change-feed page was not returned';
  end if;
  select count(*), max(revision), (array_agg(lesson_id order by revision))[1]
    into v_page_count, v_page_revision, v_page_lesson
  from public.get_native_lesson_changes(v_page_subject,v_page_revision,1);
  if v_page_count <> 1 or v_page_revision is null or v_page_lesson is null then
    raise exception 'Second bounded change-feed page was not returned';
  end if;
  select count(*), max(revision)
    into v_page_count, v_page_revision
  from public.get_native_lesson_changes(v_page_subject,v_page_revision,1);
  if v_page_count <> 1 or v_page_revision is null then
    raise exception 'Third bounded change-feed page was not returned';
  end if;
  select count(*) into v_page_count
  from public.get_native_lesson_changes(v_page_subject,v_page_revision,1);
  if v_page_count <> 0 then
    raise exception 'Change-feed cursor repeated an already delivered event';
  end if;

  -- Trusted service-role jobs may write on behalf of a learner without an
  -- end-user JWT subject. Those writes must still enter the durable feed.
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
  execute 'set local role service_role';
  insert into public.learn_lessons(id,user_id,subject_id,topic,title,description,difficulty,progress,blocks)
  values(v_service_lesson,v_user,v_subject,'Service topic','Service insert','Description','easy',0,'[{"type":"text","content":"Service content"}]'::jsonb);
  update public.learn_lessons set progress=73 where id=v_service_lesson;
  delete from public.learn_lessons where id=v_service_lesson;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  select count(*), (array_agg(deleted order by revision))[3]
    into v_count, v_deleted
  from public.get_native_lesson_changes(v_subject,0,100)
  where lesson_id=v_service_lesson;
  if v_count <> 3 or v_deleted is distinct from true then
    raise exception 'Service-role insert, update and delete were not all captured in the learner change feed';
  end if;

  -- Authenticated learner must not see another learner's feed.
  select count(*) into v_count
  from public.get_native_lesson_changes(v_other_subject,0,100);
  if v_count <> 0 then raise exception 'Cross-learner lesson changes were visible'; end if;

  if public.get_native_lesson_change_watermark(v_subject) < 1 then
    raise exception 'Lesson change watermark did not include the initial snapshot baseline';
  end if;

  -- Deleting an account cascades to lessons and must not fail because the
  -- change-feed trigger tries to recreate a child row for the deleted user.
  execute 'reset role';
  delete from auth.users where id = v_other_user;
  if exists (select 1 from auth.users where id = v_other_user) then
    raise exception 'Account cascade did not remove the test user';
  end if;
end $$;
rollback;
