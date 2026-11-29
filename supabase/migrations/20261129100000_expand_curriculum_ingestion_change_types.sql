-- Align the live ingestion audit constraint with the v2 knowledge-diff vocabulary.
alter table public.curriculum_ingestion_changes
  drop constraint if exists curriculum_ingestion_changes_type_check;
alter table public.curriculum_ingestion_changes
  add constraint curriculum_ingestion_changes_type_check
  check (change_type in (
    'document_added','document_changed','document_removed',
    'objective_added','objective_changed','objective_removed',
    'mapping_changed',
    'knowledge_added','knowledge_changed','knowledge_modified','knowledge_removed',
    'knowledge_moved','knowledge_relationship_changed','knowledge_possible_rename',
    'syllabus_version_conflict','syllabus_version_unconfirmed'
  ));

-- Restore the canonical CoMP PDF sources to the active state declared by the source registry.
update public.curriculum_sources
set allowed_domains = array['www.cambridgeinternational.org','cambridgeinternational.org'],
    frequency = 'weekly',
    discover_linked_documents = false,
    extract_text = true,
    auto_promote = false,
    active = true,
    updated_at = now()
where id in (
  'cambridge-9618-2027-2029',
  'cambridge-9709-2026-2027',
  'cambridge-9702-2025-2027'
);
