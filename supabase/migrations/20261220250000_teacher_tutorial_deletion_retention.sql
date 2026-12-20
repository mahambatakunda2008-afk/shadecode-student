-- Preserve teacher-authored educational resources and review history on account departure.
-- This migration only records exact Storage keys for later reviewed cleanup; it never deletes objects.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.account_deletion_tutorial_markers (
  transaction_id bigint not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (transaction_id, user_id)
);

create table if not exists private.account_deletion_storage_cleanup (
  id bigint generated always as identity primary key,
  account_id uuid not null,
  tutorial_id uuid,
  bucket_id text not null,
  object_name text not null,
  cleanup_status text not null check (cleanup_status in ('pending','manual_review')),
  reason text not null,
  created_at timestamptz not null default now(),
  unique (bucket_id, object_name)
);

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

alter table public.teacher_tutorials
  alter column author_id drop not null,
  add column if not exists author_label text not null default 'ShadeCode teacher',
  add column if not exists author_departed_at timestamptz,
  add column if not exists author_deletion_review_status text not null default 'not_required'
    check (author_deletion_review_status in ('not_required','manual_review')),
  add column if not exists published_by_label text not null default 'ShadeCode administrator',
  add column if not exists published_by_departed_at timestamptz;

alter table public.teacher_tutorial_reviews
  alter column reviewer_id drop not null,
  add column if not exists reviewer_label text not null default 'ShadeCode reviewer',
  add column if not exists reviewer_departed_at timestamptz,
  add column if not exists note_redacted_at timestamptz;

alter table public.teacher_tutorials
  drop constraint if exists teacher_tutorials_author_id_fkey;
alter table public.teacher_tutorials
  add constraint teacher_tutorials_author_id_fkey
  foreign key (author_id) references auth.users(id) on delete set null;

alter table public.teacher_tutorial_reviews
  drop constraint if exists teacher_tutorial_reviews_reviewer_id_fkey;
alter table public.teacher_tutorial_reviews
  add constraint teacher_tutorial_reviews_reviewer_id_fkey
  foreign key (reviewer_id) references auth.users(id) on delete set null;

create or replace function public.touch_teacher_tutorial_submission()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'in_review' and old.status in ('draft','changes_requested') then
    new.submitted_at := now();
  elsif new.status = 'verified' and old.status <> 'verified' then
    new.verified_at := coalesce(new.verified_at, now());
  elsif new.status = 'published' and old.status <> 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;

-- The marker is private and can only be written by the SECURITY DEFINER auth.users
-- trigger below. It gives the tutorial guard a transaction-scoped, non-spoofable
-- signal for this one account's attribution-only update.
create or replace function public.guard_teacher_tutorial_transition()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_author_departure boolean := false;
  v_publisher_departure boolean := false;
begin
  v_author_departure :=
    old.author_id is not null
    and new.author_id is null
    and exists (
      select 1 from private.account_deletion_tutorial_markers m
      where m.transaction_id = txid_current() and m.user_id = old.author_id
    );
  v_publisher_departure :=
    old.published_by is not null
    and new.published_by is null
    and exists (
      select 1 from private.account_deletion_tutorial_markers m
      where m.transaction_id = txid_current() and m.user_id = old.published_by
    );

  if v_author_departure or v_publisher_departure then
    if (v_author_departure and (
          new.author_label <> 'Former teacher'
          or new.author_departed_at is null
          or new.author_deletion_review_status <> 'manual_review'
        ))
       or (not v_author_departure and (
          new.author_id is distinct from old.author_id
          or new.author_label is distinct from old.author_label
          or new.author_departed_at is distinct from old.author_departed_at
          or new.author_deletion_review_status is distinct from old.author_deletion_review_status
        )) then
      raise exception 'Account deletion may only neutralize verified author attribution';
    end if;

    if (v_publisher_departure and (
          new.published_by_label <> 'Former administrator'
          or new.published_by_departed_at is null
        ))
       or (not v_publisher_departure and (
          new.published_by is distinct from old.published_by
          or new.published_by_label is distinct from old.published_by_label
          or new.published_by_departed_at is distinct from old.published_by_departed_at
        )) then
      raise exception 'Account deletion may only neutralize verified publisher attribution';
    end if;

    if new.title is distinct from old.title
       or new.subject is distinct from old.subject
       or new.topic is distinct from old.topic
       or new.summary is distinct from old.summary
       or new.blocks is distinct from old.blocks
       or new.status is distinct from old.status
       or new.version is distinct from old.version
       or new.submitted_at is distinct from old.submitted_at
       or new.verified_at is distinct from old.verified_at
       or new.published_at is distinct from old.published_at then
      raise exception 'Account deletion may not alter tutorial content or lifecycle state';
    end if;
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'Tutorial changes require an authenticated user';
  end if;

  if auth.uid() = old.author_id then
    if old.status not in ('draft','changes_requested') then
      raise exception 'Only an editable draft can be changed by its author';
    end if;
    if new.status not in ('draft','changes_requested','in_review') then
      raise exception 'Authors may only save drafts or submit them for review';
    end if;
    if new.author_id is distinct from old.author_id
       or new.author_label is distinct from old.author_label
       or new.author_departed_at is distinct from old.author_departed_at
       or new.author_deletion_review_status is distinct from old.author_deletion_review_status
       or new.published_by_label is distinct from old.published_by_label
       or new.published_by_departed_at is distinct from old.published_by_departed_at
       or new.published_at is not null
       or new.published_by is not null then
      raise exception 'Authors cannot transfer or publish tutorials';
    end if;
    if new.version not in (old.version, old.version + 1) then
      raise exception 'Tutorial versions must advance exactly once per content edit';
    end if;
    if new.status = 'in_review' and (
      char_length(trim(new.title)) < 3
      or char_length(trim(new.subject)) = 0
      or jsonb_array_length(new.blocks) = 0
    ) then
      raise exception 'A title, subject and at least one content block are required';
    end if;
  elsif old.status = 'verified'
        and old.author_deletion_review_status = 'not_required'
        and new.status = 'published'
        and has_role(auth.uid(), 'admin'::text) then
    if new.author_id is distinct from old.author_id
       or new.author_label is distinct from old.author_label
       or new.author_departed_at is distinct from old.author_departed_at
       or new.author_deletion_review_status is distinct from old.author_deletion_review_status
       or new.published_by is distinct from old.published_by
       or new.published_by_label is distinct from old.published_by_label
       or new.published_by_departed_at is distinct from old.published_by_departed_at
       or new.published_at is distinct from old.published_at
       or new.title is distinct from old.title
       or new.subject is distinct from old.subject
       or new.topic is distinct from old.topic
       or new.summary is distinct from old.summary
       or new.blocks is distinct from old.blocks
       or new.version is distinct from old.version
       or new.published_by is distinct from auth.uid() then
      raise exception 'Publishing cannot alter the verified tutorial version';
    end if;
  else
    if not (
         (old.status = 'in_review' and new.status in ('verified','changes_requested','rejected'))
         or (
           old.author_deletion_review_status = 'manual_review'
           and old.status in ('in_review','verified','changes_requested','rejected','published')
           and new.status in ('verified','changes_requested','rejected')
         )
       )
       or not (has_role(auth.uid(), 'teacher'::text) or has_role(auth.uid(), 'admin'::text)) then
      raise exception 'Reviewers may only decide on submitted or departure-held tutorials';
    end if;
    if new.author_id is distinct from old.author_id
       or new.author_label is distinct from old.author_label
       or new.author_departed_at is distinct from old.author_departed_at
       or new.published_by_label is distinct from old.published_by_label
       or new.published_by_departed_at is distinct from old.published_by_departed_at
       or new.title is distinct from old.title
       or new.subject is distinct from old.subject
       or new.topic is distinct from old.topic
       or new.summary is distinct from old.summary
       or new.blocks is distinct from old.blocks
       or new.version is distinct from old.version then
      raise exception 'Reviewers cannot edit tutorial content or author attribution';
    end if;
    if new.author_deletion_review_status is distinct from old.author_deletion_review_status
       and not (
         old.author_deletion_review_status = 'manual_review'
         and new.author_deletion_review_status = 'not_required'
         and new.status = 'verified'
       ) then
      raise exception 'Only a verified departure re-review may clear the manual-review hold';
    end if;

    if not exists (
      select 1 from public.teacher_tutorial_reviews r
      where r.tutorial_id = old.id
        and r.tutorial_version = old.version
        and r.reviewer_id = auth.uid()
        and r.verdict = new.status
    ) then
      raise exception 'A matching version-bound review must be recorded before changing status';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_teacher_tutorial_transition() from public, anon, authenticated;

create or replace function public.retain_teacher_tutorials_on_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = public, private, storage, pg_temp
as $$
begin
  insert into private.account_deletion_tutorial_markers(transaction_id, user_id)
  values (txid_current(), old.id)
  on conflict do nothing;

  -- Draft media is queued by exact object key before its tutorial is removed.
  insert into private.account_deletion_storage_cleanup
    (account_id, tutorial_id, bucket_id, object_name, cleanup_status, reason)
  select old.id, t.id, o.bucket_id, o.name, 'pending', 'unpublished_draft_removed'
  from public.teacher_tutorials t
  join storage.objects o
    on o.bucket_id = 'teacher-media'
   and (storage.foldername(o.name))[1] = old.id::text
   and (storage.foldername(o.name))[2] = t.id::text
  where t.author_id = old.id and t.status = 'draft'
  on conflict (bucket_id, object_name) do nothing;

  -- Any object in the departing account's folder that cannot be tied to a draft
  -- or a retained published tutorial is held for manual review, never deleted.
  insert into private.account_deletion_storage_cleanup
    (account_id, tutorial_id, bucket_id, object_name, cleanup_status, reason)
  select old.id, t.id, o.bucket_id, o.name, 'manual_review', 'tutorial_media_ownership_or_state_requires_review'
  from storage.objects o
  left join public.teacher_tutorials t
    on t.id::text = (storage.foldername(o.name))[2]
   and t.author_id = old.id
  where o.bucket_id = 'teacher-media'
    and (storage.foldername(o.name))[1] = old.id::text
    and (t.id is null or t.status <> 'draft')
  on conflict (bucket_id, object_name) do nothing;

  -- Drafts are unpublished personal work and may be removed. Submitted or
  -- verified-but-unpublished work is retained but explicitly held for review.
  delete from public.teacher_tutorials
   where author_id = old.id and status = 'draft';

  -- Review notes can contain personal details about the departing author.
  -- Keep verdicts and reviewer attribution, but redact all free text on their tutorials.
  update public.teacher_tutorial_reviews r
     set note = null,
         note_redacted_at = coalesce(r.note_redacted_at, now())
   where r.note is not null
     and r.tutorial_id in (
       select t.id from public.teacher_tutorials t where t.author_id = old.id
     );

  update public.teacher_tutorials
     set author_id = case when author_id = old.id then null else author_id end,
         author_label = case when author_id = old.id then 'Former teacher' else author_label end,
         author_departed_at = case when author_id = old.id then coalesce(author_departed_at, now()) else author_departed_at end,
         author_deletion_review_status = case when author_id = old.id then 'manual_review' else author_deletion_review_status end,
         published_by = case when published_by = old.id then null else published_by end,
         published_by_label = case when published_by = old.id then 'Former administrator' else published_by_label end,
         published_by_departed_at = case when published_by = old.id then coalesce(published_by_departed_at, now()) else published_by_departed_at end
   where author_id = old.id or published_by = old.id;

  -- Preserve verdicts, redact free-text reviewer notes conservatively.
  update public.teacher_tutorial_reviews
     set reviewer_id = null,
         reviewer_label = 'Former reviewer',
         reviewer_departed_at = coalesce(reviewer_departed_at, now()),
         note = null,
         note_redacted_at = coalesce(note_redacted_at, now())
   where reviewer_id = old.id;

  delete from private.account_deletion_tutorial_markers
   where transaction_id = txid_current() and user_id = old.id;

  return old;
end;
$$;

revoke all on function public.retain_teacher_tutorials_on_account_deletion()
  from public, anon, authenticated;

drop trigger if exists auth_user_teacher_tutorial_retention on auth.users;
create trigger auth_user_teacher_tutorial_retention
before delete on auth.users
for each row execute function public.retain_teacher_tutorials_on_account_deletion();

comment on column public.teacher_tutorials.author_label is
  'Neutral author attribution retained after the original teacher account departs.';
comment on column public.teacher_tutorials.author_deletion_review_status is
  'Non-published tutorial content is held for manual review after its author departs.';
comment on column public.teacher_tutorial_reviews.reviewer_label is
  'Neutral reviewer attribution retained after the original reviewer account departs.';
comment on column public.teacher_tutorial_reviews.note_redacted_at is
  'Timestamp when reviewer free-text was redacted on account departure.';
comment on column public.teacher_tutorials.published_by_label is
  'Neutral publisher attribution retained after the publishing administrator departs.';
comment on column public.teacher_tutorials.published_by_departed_at is
  'Timestamp when the publishing administrator account departed.';


-- A departing author leaves a manual-review hold. A fresh authenticated
-- reviewer must verify the retained version before it can be published.
create or replace function public.review_teacher_tutorial(
  p_tutorial_id uuid,
  p_expected_version integer,
  p_verdict text,
  p_note text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author uuid;
  v_status text;
  v_retention_status text;
begin
  if auth.uid() is null
     or not (has_role(auth.uid(), 'teacher'::text) or has_role(auth.uid(), 'admin'::text)) then
    raise exception 'Reviewer role required';
  end if;
  if p_verdict not in ('verified','changes_requested','rejected') then
    raise exception 'Invalid review verdict';
  end if;
  if p_verdict <> 'verified' and (p_note is null or char_length(trim(p_note)) = 0) then
    raise exception 'A note is required when changes are requested or content is rejected';
  end if;
  if p_note is not null and char_length(p_note) > 2000 then
    raise exception 'Review note is too long';
  end if;

  select author_id, status, author_deletion_review_status
    into v_author, v_status, v_retention_status
  from public.teacher_tutorials
  where id = p_tutorial_id and version = p_expected_version
  for update;

  if not found
     or not (
       (v_status = 'in_review' and v_retention_status = 'not_required')
       or (v_retention_status = 'manual_review'
           and v_status in ('in_review','verified','changes_requested','rejected','published'))
     )
     or (v_author is null and v_retention_status <> 'manual_review') then
    raise exception 'Tutorial version is no longer eligible for review';
  end if;

  insert into public.teacher_tutorial_reviews(tutorial_id, tutorial_version, reviewer_id, verdict, note)
  values (p_tutorial_id, p_expected_version, auth.uid(), p_verdict, nullif(trim(p_note), ''))
  on conflict (tutorial_id, tutorial_version, reviewer_id)
  do update set verdict = excluded.verdict, note = excluded.note, created_at = now();

  update public.teacher_tutorials
     set status = p_verdict,
         author_deletion_review_status =
           case when p_verdict = 'verified' then 'not_required' else author_deletion_review_status end
   where id = p_tutorial_id and version = p_expected_version;

  return p_verdict;
end;
$$;

create or replace function public.publish_teacher_tutorial(
  p_tutorial_id uuid,
  p_expected_version integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not has_role(auth.uid(), 'admin'::text) then
    raise exception 'Admin role required';
  end if;

  update public.teacher_tutorials
     set status = 'published', published_by = auth.uid(), published_at = now()
   where id = p_tutorial_id
     and version = p_expected_version
     and status = 'verified'
     and author_deletion_review_status = 'not_required';

  return found;
end;
$$;

revoke all on function public.review_teacher_tutorial(uuid, integer, text, text) from public, anon;
revoke all on function public.publish_teacher_tutorial(uuid, integer) from public, anon;
grant execute on function public.review_teacher_tutorial(uuid, integer, text, text) to authenticated;
grant execute on function public.publish_teacher_tutorial(uuid, integer) to authenticated;
