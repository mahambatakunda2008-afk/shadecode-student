-- Preserve reviewed curriculum proposals while removing the departing
-- reviewer's direct Auth identity. Proposal evidence and content are retained;
-- this migration does not attempt to de-identify arbitrary evidence text.
alter table public.exam_question_topic_proposals
  alter column reviewer_id drop not null,
  drop constraint if exists exam_question_topic_proposals_reviewer_id_fkey,
  add constraint exam_question_topic_proposals_reviewer_id_fkey
    foreign key (reviewer_id) references auth.users(id) on delete set null;

comment on column public.exam_question_topic_proposals.reviewer_id is
  'Nullable Auth reviewer reference; cleared when the reviewer account is deleted.';
