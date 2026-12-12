-- Build a syllabus-derived authoring queue without generating or publishing lessons.
-- Each work item is one exact verified topic_key within an exact curriculum version.
-- Knowledge records remain source evidence; this view does not relabel or mutate them.

create or replace view public.curriculum_lesson_work_queue as
with verified_topics as (
  select
    cv.id as curriculum_version_id,
    cv.board_id,
    cv.qualification_id,
    ck.level,
    cv.syllabus_id,
    cv.syllabus_version,
    cv.subject_id,
    ck.topic_key,
    count(*)::integer as knowledge_record_count,
    count(*) filter (where ck.kind = 'topic')::integer as topic_node_count,
    count(*) filter (where ck.kind = 'content_scope')::integer as content_scope_count,
    count(*) filter (where ck.kind = 'learning_outcome')::integer as learning_outcome_count,
    coalesce(
      min(ck.title) filter (where ck.kind = 'topic'),
      min(ck.title)
    ) as display_title,
    array_agg(ck.knowledge_key order by ck.knowledge_key)
      filter (where ck.knowledge_key is not null) as knowledge_keys,
    jsonb_agg(
      jsonb_build_object(
        'id', ck.id,
        'kind', ck.kind,
        'knowledge_key', ck.knowledge_key,
        'title', ck.title,
        'content', ck.content,
        'objective_keys', ck.objective_keys,
        'provenance', ck.provenance
      ) order by ck.knowledge_key
    ) as source_records
  from public.curriculum_versions cv
  join public.curriculum_knowledge ck
    on ck.curriculum_version_id = cv.id
   and ck.status = 'verified'
  where cv.status = 'verified'
    and nullif(trim(ck.topic_key), '') is not null
    and ck.topic_key <> '{}'
  group by
    cv.id, cv.board_id, cv.qualification_id, ck.level,
    cv.syllabus_id, cv.syllabus_version, cv.subject_id, ck.topic_key
),
lesson_assets as (
  select
    curriculum_version_id,
    topic_key,
    count(*) filter (where asset_type = 'lesson')::integer as lesson_asset_count,
    count(*) filter (
      where asset_type = 'lesson'
        and review_status = 'draft'
    )::integer as draft_lesson_count,
    count(*) filter (
      where asset_type = 'lesson'
        and review_status = 'in_review'
    )::integer as in_review_lesson_count,
    count(*) filter (
      where asset_type = 'lesson'
        and review_status = 'approved'
        and published_at is not null
    )::integer as approved_lesson_count
  from public.published_learning_assets
  group by curriculum_version_id, topic_key
)
select
  t.curriculum_version_id,
  t.board_id,
  t.qualification_id,
  t.level,
  t.syllabus_id,
  t.syllabus_version,
  t.subject_id,
  t.topic_key,
  t.display_title,
  t.knowledge_record_count,
  t.topic_node_count,
  t.content_scope_count,
  t.learning_outcome_count,
  coalesce(t.knowledge_keys, array[]::text[]) as knowledge_keys,
  t.source_records,
  coalesce(a.lesson_asset_count, 0) as lesson_asset_count,
  coalesce(a.draft_lesson_count, 0) as draft_lesson_count,
  coalesce(a.in_review_lesson_count, 0) as in_review_lesson_count,
  coalesce(a.approved_lesson_count, 0) as approved_lesson_count,
  (coalesce(a.approved_lesson_count, 0) = 0) as needs_approved_lesson
from verified_topics t
left join lesson_assets a
  on a.curriculum_version_id = t.curriculum_version_id
 and a.topic_key = t.topic_key;

comment on view public.curriculum_lesson_work_queue is
  'Authoring worklist grouped by exact verified curriculum version and topic_key; not a lesson catalogue and never learner-visible.';

revoke all on public.curriculum_lesson_work_queue from public, anon, authenticated;
grant select on public.curriculum_lesson_work_queue to service_role;
