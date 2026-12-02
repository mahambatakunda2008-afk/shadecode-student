-- Consume a Verify receipt only inside the same transaction that finalizes
-- the server-graded lesson quiz. The browser never supplies scores or evidence.
create table if not exists public.cortex_verify_intervention_assessment_links (
  receipt_id uuid primary key references public.cortex_verify_intervention_receipts(id) on delete cascade,
  attempt_id uuid not null unique references public.lesson_quiz_attempts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cortex_verify_intervention_assessment_links enable row level security;
revoke all on public.cortex_verify_intervention_assessment_links from public, anon, authenticated;
grant select, insert, update, delete on public.cortex_verify_intervention_assessment_links to service_role;

-- Keep the receipt's consumed pair valid if an attempt is ever deleted.
alter table public.cortex_verify_intervention_receipts
  drop constraint if exists cortex_verify_intervention_receipts_consumed_attempt_id_fkey;
alter table public.cortex_verify_intervention_receipts
  add constraint cortex_verify_receipts_consumed_attempt_fk
  foreign key (consumed_attempt_id) references public.lesson_quiz_attempts(id) on delete restrict;

create or replace function public.complete_lesson_quiz_attempt_with_verify_receipt(
  p_attempt_id uuid,
  p_receipt_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_receipt public.cortex_verify_intervention_receipts%rowtype;
  v_attempt public.lesson_quiz_attempts%rowtype;
  v_lesson public.learn_lessons%rowtype;
  v_subject_id text;
  v_topic_key text;
  v_topic_id text;
  v_matches integer;
  v_result jsonb;
begin
  if v_user_id is null then raise exception 'Unauthorized'; end if;

  if p_receipt_id is not null then
    select * into v_receipt
    from public.cortex_verify_intervention_receipts
    where id = p_receipt_id and user_id = v_user_id
    for update;
    if not found then raise exception 'Verify intervention receipt not found'; end if;

    select * into v_attempt
    from public.lesson_quiz_attempts
    where id = p_attempt_id and user_id = v_user_id
    for update;
    if not found then raise exception 'Quiz attempt not found'; end if;

    select * into v_lesson
    from public.learn_lessons
    where id = v_attempt.lesson_id and user_id = v_user_id;
    if not found then raise exception 'Lesson not found or not owned by learner'; end if;

    select cv.subject_id, count(*)::integer, min(ck.knowledge_key), min(ck.title)
      into v_subject_id, v_matches, v_topic_key, v_topic_id
    from public.curriculum_versions cv
    join public.curriculum_knowledge ck
      on ck.curriculum_version_id = cv.id
    where cv.id = v_lesson.curriculum_version_id
      and cv.status = 'verified'
      and ck.kind = 'topic'
      and ck.status = 'verified'
      and ck.provenance->>'mappingStatus' = 'verified'
      and (
        lower(trim(ck.title)) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
        or lower(trim(ck.knowledge_key)) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
        or lower(trim(coalesce(ck.topic_key,''))) = lower(trim(coalesce(v_lesson.topic, v_lesson.title)))
      )
    group by cv.subject_id;

    if v_matches is distinct from 1
       or v_subject_id is distinct from v_receipt.subject_key
       or (select syllabus_id from public.curriculum_versions where id = v_lesson.curriculum_version_id) is distinct from v_receipt.syllabus_id
       or v_topic_key is distinct from v_receipt.curriculum_topic_key
       or v_topic_id is distinct from v_receipt.topic_id then
      raise exception 'Verify receipt does not match this lesson curriculum topic';
    end if;

    if v_receipt.expires_at <= now() then raise exception 'Verify intervention receipt expired'; end if;
    if v_receipt.consumed_attempt_id is not null
       and v_receipt.consumed_attempt_id <> p_attempt_id then
      raise exception 'Verify intervention receipt already consumed';
    end if;
  end if;

  v_result := public.complete_lesson_quiz_attempt(p_attempt_id);

  if p_receipt_id is not null then
    if v_receipt.consumed_attempt_id is null then
      update public.cortex_verify_intervention_receipts
      set consumed_attempt_id = p_attempt_id, consumed_at = now()
      where id = p_receipt_id and user_id = v_user_id
        and consumed_attempt_id is null and expires_at > now();
      if not found then raise exception 'Verify intervention receipt could not be consumed'; end if;
    end if;

    insert into public.cortex_verify_intervention_assessment_links(receipt_id, attempt_id, user_id)
    values (p_receipt_id, p_attempt_id, v_user_id)
    on conflict (receipt_id) do nothing;

    if not exists (
      select 1 from public.cortex_verify_intervention_assessment_links
      where receipt_id = p_receipt_id and attempt_id = p_attempt_id and user_id = v_user_id
    ) then raise exception 'Verify intervention receipt is linked to another assessment'; end if;

    v_result := v_result || jsonb_build_object('verifyInterventionLinked', true);
  end if;

  return v_result;
end;
$$;

revoke all on function public.complete_lesson_quiz_attempt_with_verify_receipt(uuid,uuid) from public, anon;
grant execute on function public.complete_lesson_quiz_attempt_with_verify_receipt(uuid,uuid) to authenticated;
