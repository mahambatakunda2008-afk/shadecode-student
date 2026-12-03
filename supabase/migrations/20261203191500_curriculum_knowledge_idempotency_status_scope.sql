-- Keep archived history separate from the active ingestion identity. A later
-- source refresh may legitimately recreate a draft row after its prior draft
-- duplicate was archived; archived rows must not block that re-ingestion.
drop index if exists public.curriculum_knowledge_source_fingerprint_uidx;

create unique index curriculum_knowledge_source_fingerprint_uidx
  on public.curriculum_knowledge (
    curriculum_version_id,
    source_document_id,
    knowledge_key,
    content_fingerprint,
    status
  );
