do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end
$$;

create schema if not exists auth;
create table auth.users (id uuid primary key);

create schema if not exists storage;
create or replace function storage.foldername(name text)
returns text[] language sql immutable as $$
  select case
    when array_length(parts, 1) > 1 then parts[1:array_length(parts, 1) - 1]
    else '{}'::text[]
  end
  from (select string_to_array(name, '/') as parts) s;
$$;

create table storage.objects (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null,
  unique(bucket_id, name)
);

create table public.teacher_tutorials (
  id uuid primary key,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject text not null,
  topic text,
  summary text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  status text not null check (status in ('draft','in_review','verified','published','changes_requested','rejected')),
  version integer not null default 1,
  submitted_at timestamptz,
  verified_at timestamptz,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teacher_tutorial_reviews (
  id uuid primary key default gen_random_uuid(),
  tutorial_id uuid not null references public.teacher_tutorials(id) on delete cascade,
  tutorial_version integer not null,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  verdict text not null check (verdict in ('verified','changes_requested','rejected')),
  note text,
  created_at timestamptz not null default now(),
  unique (tutorial_id, tutorial_version, reviewer_id)
);

create or replace function auth.uid()
returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function public.has_role(uuid, text)
returns boolean language sql stable as $$ select true; $$;

create or replace function public.bump_teacher_tutorial_version()
returns trigger language plpgsql as $$
begin
  if new.blocks is distinct from old.blocks
     or new.title is distinct from old.title
     or new.subject is distinct from old.subject
     or new.topic is distinct from old.topic
     or new.summary is distinct from old.summary then
    new.version := old.version + 1;
    if old.status in ('verified','published') then
      raise exception 'Verified or published tutorials must be copied into a new draft before editing';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.touch_teacher_tutorial_submission()
returns trigger language plpgsql as $$
begin
  if new.status = 'in_review' and old.status in ('draft','changes_requested') then
    new.submitted_at := now();
  elsif new.status = 'verified' then
    new.verified_at := now();
  elsif new.status = 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;

create or replace function public.guard_teacher_tutorial_transition()
returns trigger language plpgsql security definer set search_path = public as $$
begin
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
  elsif old.status = 'verified' and new.status = 'published' and has_role(auth.uid(), 'admin') then
    if new.author_id is distinct from old.author_id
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
    if old.status <> 'in_review'
       or new.status not in ('verified','changes_requested','rejected')
       or not (has_role(auth.uid(), 'teacher') or has_role(auth.uid(), 'admin')) then
      raise exception 'Reviewers may only decide on submitted tutorials';
    end if;
    if new.author_id is distinct from old.author_id
       or new.title is distinct from old.title
       or new.subject is distinct from old.subject
       or new.topic is distinct from old.topic
       or new.summary is distinct from old.summary
       or new.blocks is distinct from old.blocks
       or new.version is distinct from old.version then
      raise exception 'Reviewers cannot edit tutorial content';
    end if;
    if not exists (
      select 1 from public.teacher_tutorial_reviews r
      where r.tutorial_id = old.id and r.tutorial_version = old.version
        and r.reviewer_id = auth.uid() and r.verdict = new.status
    ) then
      raise exception 'A matching version-bound review must be recorded before changing status';
    end if;
  end if;
  return new;
end;
$$;

create trigger teacher_tutorial_version_guard before update on public.teacher_tutorials
for each row execute function public.bump_teacher_tutorial_version();
create trigger teacher_tutorial_submission_timestamps before update on public.teacher_tutorials
for each row execute function public.touch_teacher_tutorial_submission();
create trigger teacher_tutorial_transition_guard before update on public.teacher_tutorials
for each row execute function public.guard_teacher_tutorial_transition();
