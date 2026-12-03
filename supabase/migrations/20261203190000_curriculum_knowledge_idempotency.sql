-- Stable fingerprint for source-derived knowledge. The content hash permits
-- identical records to be de-duplicated without collapsing distinct records
-- that happen to reuse the same human-readable knowledge_key.
alter table public.curriculum_knowledge
  add column if not exists content_fingerprint text
  generated always as (md5(content)) stored;

-- Preserve one canonical draft row for each exact duplicate group. The archived
-- rows remain recoverable and retain their original IDs and payloads.
with ranked as (
  select
    id,
    first_value(id) over (
      partition by curriculum_version_id, source_document_id, knowledge_key, md5(content)
      order by created_at asc, id asc
    ) as canonical_id,
    row_number() over (
      partition by curriculum_version_id, source_document_id, knowledge_key, md5(content)
      order by created_at asc, id asc
    ) as duplicate_rank
  from public.curriculum_knowledge
  where source_document_id is not null
)
update public.curriculum_knowledge as knowledge
set
  status = 'archived',
  provenance = knowledge.provenance || jsonb_build_object(
    'deduplication',
    jsonb_build_object(
      'reason', 'Exact duplicate source-derived knowledge row; retained canonical record.',
      'canonicalRecordId', ranked.canonical_id,
      'archivedAt', now()
    )
  ),
  updated_at = now()
from ranked
where ranked.id = knowledge.id
  and ranked.duplicate_rank > 1
  and knowledge.status = 'draft';

create unique index if not exists curriculum_knowledge_source_fingerprint_uidx
  on public.curriculum_knowledge (
    curriculum_version_id,
    source_document_id,
    knowledge_key,
    content_fingerprint
  );

comment on column public.curriculum_knowledge.content_fingerprint is
  'MD5 fingerprint of normalized stored content used only to make source ingestion idempotent; not a source-authority verification hash.';
