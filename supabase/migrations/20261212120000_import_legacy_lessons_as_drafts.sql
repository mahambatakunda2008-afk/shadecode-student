-- Import the existing shared lesson bank into the reviewed curriculum asset workflow.
-- Every imported record remains a draft. This migration deliberately does not publish
-- content, infer objective coverage, or expose drafts to learners.
with subject_map as (
  select * from (values
    ('physics', 'physics'),
    ('mathematics', 'mathematics'),
    ('computer science', 'computer-science'),
    ('biology', 'biology')
  ) as m(legacy_subject, curriculum_subject)
),
source_lessons as (
  select
    l.id as source_lesson_id,
    l.title as source_title,
    coalesce(nullif(trim(l.topic), ''), l.title) as source_topic,
    l.subject as source_subject,
    l.difficulty,
    l.blocks,
    l.search_text,
    sm.curriculum_subject
  from public.lesson_library l
  join subject_map sm on lower(trim(l.subject)) = sm.legacy_subject
  where jsonb_typeof(l.blocks) = 'array'
    and jsonb_array_length(l.blocks) > 0
    and not exists (
      select 1
      from jsonb_array_elements(l.blocks) block
      where jsonb_typeof(block) <> 'object'
        or coalesce(block->>'type', '') = ''
        or coalesce(jsonb_typeof(block->'content'), '') <> 'string'
    )
),
mapped as (
  select
    s.*,
    cv.id as curriculum_version_id,
    cv.board_id,
    cv.qualification_id,
    cv.syllabus_id,
    cv.syllabus_version,
    cv.subject_id
  from source_lessons s
  join public.curriculum_versions cv
    on cv.subject_id = s.curriculum_subject
   and cv.status = 'verified'
)
insert into public.published_learning_assets (
  curriculum_version_id,
  asset_key,
  asset_version,
  asset_type,
  title,
  subject_id,
  topic_key,
  objective_keys,
  content,
  content_hash,
  provenance,
  quality_checks,
  review_status,
  published_at
)
select
  m.curriculum_version_id,
  'legacy-lesson-' || m.source_lesson_id::text,
  1,
  'lesson',
  coalesce(nullif(trim(regexp_replace(m.source_title, '^Cortex is building[[:space:]]*', '', 'i')), ''), m.source_title),
  m.subject_id,
  coalesce(nullif(trim(both '-' from regexp_replace(lower(m.source_topic), '[^a-z0-9]+', '-', 'g')), ''), 'untitled-topic'),
  '{}'::text[],
  m.blocks,
  encode(digest(convert_to(m.blocks::text, 'UTF8'), 'sha256'), 'hex'),
  jsonb_build_object(
    'import_source', 'lesson_library',
    'source_lesson_id', m.source_lesson_id,
    'source_subject', m.source_subject,
    'source_title', m.source_title,
    'source_difficulty', m.difficulty,
    'source_search_text', left(coalesce(m.search_text, ''), 4000),
    'curriculum_mapping', 'verified_subject_version_only',
    'imported_at', now()
  ),
  jsonb_build_object(
    'legacy_import', true,
    'block_structure_valid', true,
    'syllabus_topic_mapping', 'requires_editor_review',
    'objective_alignment', 'not_assessed',
    'duplicate_review', 'required',
    'publication_eligible', false
  ),
  'draft',
  null
from mapped m
on conflict (curriculum_version_id, asset_key, asset_version) do nothing;
