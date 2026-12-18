begin;

-- Trusted fixture setup runs as the database owner, not as the Edge Function role.
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),
 ('00000000-0000-4000-8000-000000000004')
on conflict do nothing;

insert into public.speech_pronunciation_reviewers(user_id, reviewer_code, active) values
 ('00000000-0000-4000-8000-000000000001', 'reviewer-a', true),
 ('00000000-0000-4000-8000-000000000002', 'reviewer-b', true),
 ('00000000-0000-4000-8000-000000000003', 'reviewer-c', true),
 ('00000000-0000-4000-8000-000000000004', 'contributor-reviewer', true)
on conflict (user_id) do nothing;

set local role service_role;

-- Client roles receive no direct table access; the Edge Function's server role does.
do $$
begin
  if has_table_privilege('anon', 'public.speech_pronunciation_contributions', 'SELECT') then
    raise exception 'anon unexpectedly has contribution access';
  end if;
  if has_table_privilege('authenticated', 'public.speech_pronunciation_reviews', 'INSERT') then
    raise exception 'authenticated unexpectedly has review insert access';
  end if;
  if not has_table_privilege('service_role', 'public.speech_pronunciation_contributions', 'INSERT') then
    raise exception 'service_role is missing contribution insert access';
  end if;
end
$$;

-- Initial submission is audited atomically.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000004',
  'mwana', 'mwaana', 'SHONA', array['ZW'], 'CONVERSATIONAL',
  'text-submission-001', 'TEXT_ONLY', now()
);
do $$
begin
  if (select count(*) from public.speech_pronunciation_audit
      where contribution_ref = '10000000-0000-4000-8000-000000000001'
        and event_type = 'SUBMITTED') <> 1 then
    raise exception 'Submission audit event was not written';
  end if;
end
$$;

-- One approval is insufficient. Two distinct reviewers release the entry.
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000001', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'pronunciation-checked'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000001') <> 'SUBMITTED' then
    raise exception 'One approval incorrectly released a contribution';
  end if;
end
$$;
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000001', 1,
  '00000000-0000-4000-8000-000000000002', 'reviewer-b',
  'APPROVE', 'CLEARED', 'regional-variant-checked'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000001') <> 'APPROVED' then
    raise exception 'Two independent approvals did not release contribution';
  end if;
end
$$;

-- A fresh submission remains open for reviewer-gate tests.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-000000000004',
  'mudzidzi', 'mu-dzi-dzi', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-005', 'TEXT_ONLY', now()
);

-- Self-review is rejected in the database even if a caller bypasses the Edge Function.
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000005', 1,
      '00000000-0000-4000-8000-000000000004', 'contributor-reviewer',
      'APPROVE', 'CLEARED', 'self-review-attempt'
    );
    raise exception 'Self-review unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Self-review unexpectedly succeeded' then raise; end if;
  end;
end
$$;

-- Inactive reviewer assignments cannot submit decisions.
update public.speech_pronunciation_reviewers
   set active = false
 where user_id = '00000000-0000-4000-8000-000000000003';
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000005', 1,
      '00000000-0000-4000-8000-000000000003', 'reviewer-c',
      'APPROVE', 'CLEARED', 'inactive-reviewer'
    );
    raise exception 'Inactive reviewer unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Inactive reviewer unexpectedly succeeded' then raise; end if;
  end;
end
$$;
update public.speech_pronunciation_reviewers
   set active = true
 where user_id = '00000000-0000-4000-8000-000000000003';

-- Duplicate reviewer identity for a revision is rejected.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000004',
  'mangwana', 'mangwaana', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-002', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000002', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'first-review'
);
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000002', 1,
      '00000000-0000-4000-8000-000000000001', 'reviewer-a',
      'APPROVE', 'CLEARED', 'duplicate-review'
    );
    raise exception 'Duplicate reviewer decision unexpectedly succeeded';
  exception when unique_violation then
    null;
  end;
end
$$;

-- A reviewer cannot approve without clearing rights.
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000002', 1,
      '00000000-0000-4000-8000-000000000002', 'reviewer-b',
      'APPROVE', 'PENDING', 'rights-pending'
    );
    raise exception 'Approval with pending rights unexpectedly succeeded';
  exception when check_violation then
    null;
  end;
end
$$;

-- A returned contribution can be revised. Prior review decisions do not count
-- toward the new revision, and the old audit history remains intact.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  'mukoma', 'muko-ma', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-003', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'REQUEST_CHANGES', 'PENDING', 'needs-evidence'
);
update public.speech_pronunciation_contributions
   set revision = 2, status = 'SUBMITTED', rights_attested_at = now()
 where id = '10000000-0000-4000-8000-000000000003'
   and status = 'NEEDS_CHANGES';
do $$
begin
  if not exists (
    select 1 from public.speech_pronunciation_audit
     where contribution_ref = '10000000-0000-4000-8000-000000000003'
       and event_type = 'RESUBMITTED'
       and revision = 2
  ) then
    raise exception 'Resubmission audit event or stable contribution reference is missing';
  end if;
end
$$;
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 2,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'revision-two-a'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000003') <> 'SUBMITTED' then
    raise exception 'Prior revision approval leaked into current revision';
  end if;
end
$$;
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 2,
  '00000000-0000-4000-8000-000000000002', 'reviewer-b',
  'APPROVE', 'CLEARED', 'revision-two-b'
);

-- Rejection is terminal for the current revision.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000004',
  'zviroto', 'zvi-roto', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-004', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000004', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'REJECT', 'RESTRICTED', 'source-rights-restricted'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000004') <> 'REJECTED' then
    raise exception 'Rejection did not set terminal status';
  end if;
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000004', 1,
      '00000000-0000-4000-8000-000000000002', 'reviewer-b',
      'APPROVE', 'CLEARED', 'late-approval'
    );
    raise exception 'Review after rejection unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Review after rejection unexpectedly succeeded' then raise; end if;
  end;
end
$$;

-- The quota RPC is private to the server role and atomically caps each
-- authenticated user at eight submissions and thirty reviews per hour.
do $$
declare
  allowed boolean;
  i integer;
begin
  if has_function_privilege('anon', 'public.consume_speech_pronunciation_quota(uuid,text)', 'EXECUTE') then
    raise exception 'anon unexpectedly has quota RPC access';
  end if;
  if has_function_privilege('authenticated', 'public.consume_speech_pronunciation_quota(uuid,text)', 'EXECUTE') then
    raise exception 'authenticated unexpectedly has quota RPC access';
  end if;
  if not has_function_privilege('service_role', 'public.consume_speech_pronunciation_quota(uuid,text)', 'EXECUTE') then
    raise exception 'service_role is missing quota RPC access';
  end if;

  for i in 1..8 loop
    select public.consume_speech_pronunciation_quota(
      '00000000-0000-4000-8000-000000000001', 'submit'
    ) into allowed;
    if not allowed then raise exception 'Submission quota blocked before limit'; end if;
  end loop;
  select public.consume_speech_pronunciation_quota(
    '00000000-0000-4000-8000-000000000001', 'submit'
  ) into allowed;
  if allowed then raise exception 'Submission quota exceeded its limit'; end if;

  for i in 1..30 loop
    select public.consume_speech_pronunciation_quota(
      '00000000-0000-4000-8000-000000000002', 'review'
    ) into allowed;
    if not allowed then raise exception 'Review quota blocked before limit'; end if;
  end loop;
  select public.consume_speech_pronunciation_quota(
    '00000000-0000-4000-8000-000000000002', 'review'
  ) into allowed;
  if allowed then raise exception 'Review quota exceeded its limit'; end if;
end
$$;
update public.speech_pronunciation_usage
   set window_started_at = now() - interval '2 hours',
       submissions_count = 8,
       reviews_count = 30
 where user_id = '00000000-0000-4000-8000-000000000001';
do $$
declare
  allowed boolean;
begin
  select public.consume_speech_pronunciation_quota(
    '00000000-0000-4000-8000-000000000001', 'submit'
  ) into allowed;
  if not allowed then raise exception 'Expired quota window did not reset'; end if;
  if (select submissions_count from public.speech_pronunciation_usage
      where user_id = '00000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'Submission counter did not reset';
  end if;
  if (select reviews_count from public.speech_pronunciation_usage
      where user_id = '00000000-0000-4000-8000-000000000001') <> 0 then
    raise exception 'Review counter did not reset';
  end if;
end
$$;

-- Audit content cannot be edited or deleted.
do $$
begin
  begin
    update public.speech_pronunciation_audit
       set detail_code = 'tampered'
     where contribution_ref = '10000000-0000-4000-8000-000000000001';
    raise exception 'Audit update unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Audit update unexpectedly succeeded' then raise; end if;
  end;
  begin
    delete from public.speech_pronunciation_audit
     where contribution_ref = '10000000-0000-4000-8000-000000000001';
    raise exception 'Audit delete unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Audit delete unexpectedly succeeded' then raise; end if;
  end;
end
$$;

-- Account deletion removes private contribution content but retains anonymized
-- audit facts and stable non-identifying contribution references.
delete from auth.users where id = '00000000-0000-4000-8000-000000000004';
do $$
begin
  if exists (select 1 from public.speech_pronunciation_contributions
             where id = '10000000-0000-4000-8000-000000000001') then
    raise exception 'Deleted contributor content was not removed';
  end if;
  if not exists (select 1 from public.speech_pronunciation_audit
                 where contribution_ref = '10000000-0000-4000-8000-000000000001'
                   and contribution_id is null
                   and actor_user_id is null) then
    raise exception 'Audit history was not retained and anonymized';
  end if;
end
$$;

reset role;
rollback;in;
set local role service_role;

insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),
 ('00000000-0000-4000-8000-000000000004')
on conflict do nothing;

insert into public.speech_pronunciation_reviewers(user_id, reviewer_code, active) values
 ('00000000-0000-4000-8000-000000000001', 'reviewer-a', true),
 ('00000000-0000-4000-8000-000000000002', 'reviewer-b', true),
 ('00000000-0000-4000-8000-000000000003', 'reviewer-c', true),
 ('00000000-0000-4000-8000-000000000004', 'contributor-reviewer', true)
on conflict (user_id) do nothing;

-- Client roles receive no direct table access; the Edge Function's server role does.
do $$
begin
  if has_table_privilege('anon', 'public.speech_pronunciation_contributions', 'SELECT') then
    raise exception 'anon unexpectedly has contribution access';
  end if;
  if has_table_privilege('authenticated', 'public.speech_pronunciation_reviews', 'INSERT') then
    raise exception 'authenticated unexpectedly has review insert access';
  end if;
  if not has_table_privilege('service_role', 'public.speech_pronunciation_contributions', 'INSERT') then
    raise exception 'service_role is missing contribution insert access';
  end if;
end
$$;

-- Initial submission is audited atomically.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000004',
  'mwana', 'mwaana', 'SHONA', array['ZW'], 'CONVERSATIONAL',
  'text-submission-001', 'TEXT_ONLY', now()
);
do $$
begin
  if (select count(*) from public.speech_pronunciation_audit
      where contribution_ref = '10000000-0000-4000-8000-000000000001'
        and event_type = 'SUBMITTED') <> 1 then
    raise exception 'Submission audit event was not written';
  end if;
end
$$;

-- One approval is insufficient. Two distinct reviewers release the entry.
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000001', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'pronunciation-checked'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000001') <> 'SUBMITTED' then
    raise exception 'One approval incorrectly released a contribution';
  end if;
end
$$;
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000001', 1,
  '00000000-0000-4000-8000-000000000002', 'reviewer-b',
  'APPROVE', 'CLEARED', 'regional-variant-checked'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000001') <> 'APPROVED' then
    raise exception 'Two independent approvals did not release contribution';
  end if;
end
$$;

-- A fresh submission remains open for reviewer-gate tests.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-000000000004',
  'mudzidzi', 'mu-dzi-dzi', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-005', 'TEXT_ONLY', now()
);



-- Duplicate reviewer identity for a revision is rejected.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000004',
  'mangwana', 'mangwaana', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-002', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000002', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'first-review'
);
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000002', 1,
      '00000000-0000-4000-8000-000000000001', 'reviewer-a',
      'APPROVE', 'CLEARED', 'duplicate-review'
    );
    raise exception 'Duplicate reviewer decision unexpectedly succeeded';
  exception when unique_violation then
    null;
  end;
end
$$;

-- A reviewer cannot approve without clearing rights.
do $$
begin
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000002', 1,
      '00000000-0000-4000-8000-000000000002', 'reviewer-b',
      'APPROVE', 'PENDING', 'rights-pending'
    );
    raise exception 'Approval with pending rights unexpectedly succeeded';
  exception when check_violation then
    null;
  end;
end
$$;

-- A returned contribution can be revised. Prior review decisions do not count
-- toward the new revision, and the old audit history remains intact.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  'mukoma', 'muko-ma', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-003', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'REQUEST_CHANGES', 'PENDING', 'needs-evidence'
);
update public.speech_pronunciation_contributions
   set revision = 2, status = 'SUBMITTED', rights_attested_at = now()
 where id = '10000000-0000-4000-8000-000000000003'
   and status = 'NEEDS_CHANGES';
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 2,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'APPROVE', 'CLEARED', 'revision-two-a'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000003') <> 'SUBMITTED' then
    raise exception 'Prior revision approval leaked into current revision';
  end if;
end
$$;
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000003', 2,
  '00000000-0000-4000-8000-000000000002', 'reviewer-b',
  'APPROVE', 'CLEARED', 'revision-two-b'
);

-- Rejection is terminal for the current revision.
insert into public.speech_pronunciation_contributions(
  id, contributor_user_id, written_form, engine_form, language, region_tags,
  register, source_reference, rights_basis, rights_attested_at
) values (
  '10000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000004',
  'zviroto', 'zvi-roto', 'SHONA', array[]::text[], 'UNKNOWN',
  'text-submission-004', 'TEXT_ONLY', now()
);
insert into public.speech_pronunciation_reviews(
  contribution_id, revision, reviewer_user_id, reviewer_code,
  decision, rights_decision, note_code
) values (
  '10000000-0000-4000-8000-000000000004', 1,
  '00000000-0000-4000-8000-000000000001', 'reviewer-a',
  'REJECT', 'RESTRICTED', 'source-rights-restricted'
);
do $$
begin
  if (select status from public.speech_pronunciation_contributions
      where id = '10000000-0000-4000-8000-000000000004') <> 'REJECTED' then
    raise exception 'Rejection did not set terminal status';
  end if;
  begin
    insert into public.speech_pronunciation_reviews(
      contribution_id, revision, reviewer_user_id, reviewer_code,
      decision, rights_decision, note_code
    ) values (
      '10000000-0000-4000-8000-000000000004', 1,
      '00000000-0000-4000-8000-000000000002', 'reviewer-b',
      'APPROVE', 'CLEARED', 'late-approval'
    );
    raise exception 'Review after rejection unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Review after rejection unexpectedly succeeded' then raise; end if;
  end;
end
$$;

-- Audit content cannot be edited or deleted.
do $$
begin
  begin
    update public.speech_pronunciation_audit
       set detail_code = 'tampered'
     where contribution_ref = '10000000-0000-4000-8000-000000000001';
    raise exception 'Audit update unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Audit update unexpectedly succeeded' then raise; end if;
  end;
  begin
    delete from public.speech_pronunciation_audit
     where contribution_ref = '10000000-0000-4000-8000-000000000001';
    raise exception 'Audit delete unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Audit delete unexpectedly succeeded' then raise; end if;
  end;
end
$$;

-- Account deletion removes private contribution content but retains anonymized
-- audit facts and stable non-identifying contribution references.
delete from auth.users where id = '00000000-0000-4000-8000-000000000004';
do $$
begin
  if exists (select 1 from public.speech_pronunciation_contributions
             where id = '10000000-0000-4000-8000-000000000001') then
    raise exception 'Deleted contributor content was not removed';
  end if;
  if not exists (select 1 from public.speech_pronunciation_audit
                 where contribution_ref = '10000000-0000-4000-8000-000000000001'
                   and contribution_id is null
                   and actor_user_id is null) then
    raise exception 'Audit history was not retained and anonymized';
  end if;
end
$$;

reset role;
rollback;
