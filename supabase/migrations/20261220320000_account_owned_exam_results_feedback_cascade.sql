-- These are account-owned learning history and raw feedback, not institutional records.
-- Formal school records must use a separate governed record model with explicit
-- retention, access, export and deletion rules.
alter table public.exam_results
  drop constraint if exists exam_results_user_id_fkey,
  add constraint exam_results_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade;

alter table public.feedback
  drop constraint if exists feedback_user_id_fkey,
  add constraint feedback_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade;

comment on column public.exam_results.user_id is
  'Account owner of practice history; rows are erased with the account. Institutional assessment records belong in a separately governed model.';
comment on column public.feedback.user_id is
  'Account owner of raw feedback; free-text feedback is erased with the account unless separately transferred into an approved support case process.';
