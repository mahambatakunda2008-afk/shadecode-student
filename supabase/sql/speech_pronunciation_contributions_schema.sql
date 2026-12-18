-- Draft schema for the native-speech-pronunciation Edge Function.
-- This is intentionally NOT a migration. Generate a timestamped migration with
-- `supabase migration new speech_pronunciation_contributions` before applying.
-- Do not run against production until reviewed and tested on a disposable branch.

create table if not exists public.speech_pronunciation_reviewers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reviewer_code text not null unique check (length(reviewer_code) between 3 and 48),
  active boolean not null default true,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id)
);

create table if not exists public.speech_pronunciation_contributions (
  id uuid primary key default gen_random_uuid(),
  contributor_user_id uuid not null references auth.users(id) on delete cascade,
  written_form text not null check (
    length(written_form) between 1 and 160 and
    written_form !~ '[[:space:]]'
  ),
  engine_form text not null check (length(engine_form) between 1 and 160),
  language text not null check (language in ('SHONA','NDEBELE','NDAU','TONGA','KALANGA','ENGLISH_ZIMBABWE')),
  region_tags text[] not null default '{}',
  register text not null default 'UNKNOWN' check (
    register in ('UNKNOWN','FORMAL','CONVERSATIONAL','URBAN','YOUTH_SLANG','ACADEMIC')
  ),
  source_reference text not null check (length(source_reference) between 1 and 240),
  rights_basis text not null check (rights_basis in ('TEXT_ONLY','PUBLIC_LICENSE','SPEAKER_CONSENTED')),
  rights_attested_at timestamptz not null,
  status text not null default 'SUBMITTED' check (
    status in ('SUBMITTED','NEEDS_CHANGES','APPROVED','REJECTED')
  ),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(region_tags) <= 12),
  check (array_position(region_tags, null) is null)
);

create table if not exists public.speech_pronunciation_reviews (
  id uuid primary key default gen_random_uuid(),
  contribution_id uuid not null references public.speech_pronunciation_contributions(id) on delete cascade,
  revision integer not null check (revision > 0),
  reviewer_user_id uuid references auth.users(id) on delete set null,
  reviewer_code text not null,
  decision text not null check (decision in ('APPROVE','REQUEST_CHANGES','REJECT')),
  rights_decision text not null check (rights_decision in ('CLEARED','RESTRICTED','PENDING')),
  note_code text not null check (length(note_code) between 3 and 48),
  created_at timestamptz not null default now(),
  unique (contribution_id, revision, reviewer_user_id),
  unique (contribution_id, revision, reviewer_code),
  check (decision <> 'APPROVE' or rights_decision = 'CLEARED')
);

create table if not exists public.speech_pronunciation_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  submissions_count integer not null default 0 check (submissions_count >= 0),
  reviews_count integer not null default 0 check (reviews_count >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.speech_pronunciation_audit (
  id bigint generated always as identity primary key,
  contribution_id uuid references public.speech_pronunciation_contributions(id) on delete set null,
  contribution_ref uuid not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('SUBMITTED','RESUBMITTED','REVIEWED')),
  revision integer not null check (revision > 0),
  detail_code text not null check (length(detail_code) between 3 and 80),
  created_at timestamptz not null default now()
);

create index if not exists speech_pronunciation_queue_idx
  on public.speech_pronunciation_contributions(status, created_at)
  where status = 'SUBMITTED';
create index if not exists speech_pronunciation_owner_idx
  on public.speech_pronunciation_contributions(contributor_user_id, updated_at desc);
create index if not exists speech_pronunciation_reviews_revision_idx
  on public.speech_pronunciation_reviews(contribution_id, revision);

-- Every table is private to server-side Edge Function access. RLS is defense
-- in depth; no direct Data API grants are given to anon/authenticated.
alter table public.speech_pronunciation_reviewers enable row level security;
alter table public.speech_pronunciation_contributions enable row level security;
alter table public.speech_pronunciation_reviews enable row level security;
alter table public.speech_pronunciation_audit enable row level security;
alter table public.speech_pronunciation_usage enable row level security;

revoke all on public.speech_pronunciation_reviewers from public, anon, authenticated;
revoke all on public.speech_pronunciation_contributions from public, anon, authenticated;
revoke all on public.speech_pronunciation_reviews from public, anon, authenticated;
revoke all on public.speech_pronunciation_audit from public, anon, authenticated;
revoke all on public.speech_pronunciation_usage from public, anon, authenticated;

grant select on public.speech_pronunciation_reviewers to service_role;
grant select, insert, update on public.speech_pronunciation_contributions to service_role;
grant select, insert on public.speech_pronunciation_reviews to service_role;
grant select, insert on public.speech_pronunciation_audit to service_role;
grant select, insert, update on public.speech_pronunciation_usage to service_role;
revoke all on sequence public.speech_pronunciation_audit_id_seq from public, anon, authenticated;
grant usage, select on sequence public.speech_pronunciation_audit_id_seq to service_role;

-- The trigger, not client input, determines whether a submission has passed
-- independent review. It runs as the inserting role (the Edge Function's
-- service_role client), not SECURITY DEFINER.
create or replace function public.refresh_speech_pronunciation_status()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  approval_count integer;
  total_reviews integer;
  current_revision integer;
  current_status text;
  current_contributor uuid;
  has_rejection boolean;
  has_change_request boolean;
begin
  select revision, status, contributor_user_id
    into current_revision, current_status, current_contributor
    from public.speech_pronunciation_contributions
   where id = new.contribution_id
   for update;

  if current_revision is null or current_revision <> new.revision then
    raise exception 'Review revision no longer matches contribution revision';
  end if;
  if current_status <> 'SUBMITTED' then
    raise exception 'Contribution is no longer accepting reviews';
  end if;
  if new.reviewer_user_id is null or new.reviewer_user_id = current_contributor then
    raise exception 'A contributor cannot review their own submission';
  end if;
  if not exists (
    select 1
      from public.speech_pronunciation_reviewers r
     where r.user_id = new.reviewer_user_id
       and r.reviewer_code = new.reviewer_code
       and r.active = true
  ) then
    raise exception 'Reviewer assignment is inactive or does not match';
  end if;

  select
    count(*) filter (where decision = 'APPROVE'),
    count(*),
    coalesce(bool_or(decision = 'REJECT'), false),
    coalesce(bool_or(decision = 'REQUEST_CHANGES'), false)
  into approval_count, total_reviews, has_rejection, has_change_request
  from public.speech_pronunciation_reviews
  where contribution_id = new.contribution_id
    and revision = new.revision;

  update public.speech_pronunciation_contributions
     set status = case
       when has_rejection then 'REJECTED'
       when has_change_request then 'NEEDS_CHANGES'
       when approval_count >= 2 and approval_count = total_reviews then 'APPROVED'
       else 'SUBMITTED'
     end,
     updated_at = now()
   where id = new.contribution_id
     and revision = new.revision;

  insert into public.speech_pronunciation_audit (
    contribution_id, contribution_ref, actor_user_id, event_type, revision, detail_code
  ) values (
    new.contribution_id,
    new.contribution_id,
    new.reviewer_user_id,
    'REVIEWED',
    new.revision,
    new.decision || '_' || new.rights_decision
  );

  return new;
end;
$$;

drop trigger if exists speech_pronunciation_review_status on public.speech_pronunciation_reviews;
create trigger speech_pronunciation_review_status
after insert on public.speech_pronunciation_reviews
for each row execute function public.refresh_speech_pronunciation_status();

-- Keep the audit ledger append-only even if a privileged application path is
-- accidentally given UPDATE or DELETE in a future change.
create or replace function public.reject_speech_pronunciation_audit_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $
begin
  if tg_op = 'DELETE' then
    raise exception 'Speech pronunciation audit events cannot be deleted';
  end if;
  if new.id is distinct from old.id
     or new.contribution_ref is distinct from old.contribution_ref
     or new.event_type is distinct from old.event_type
     or new.revision is distinct from old.revision
     or new.detail_code is distinct from old.detail_code
     or new.created_at is distinct from old.created_at
     or (new.contribution_id is distinct from old.contribution_id and new.contribution_id is not null)
     or (new.actor_user_id is distinct from old.actor_user_id and new.actor_user_id is not null) then
    raise exception 'Speech pronunciation audit event content is immutable';
  end if;
  return new;
end;
$;

drop trigger if exists speech_pronunciation_audit_immutable on public.speech_pronunciation_audit;
create trigger speech_pronunciation_audit_immutable
before update or delete on public.speech_pronunciation_audit
for each row execute function public.reject_speech_pronunciation_audit_mutation();


-- Submission and resubmission audit events are written in the same transaction
-- as the contribution row, so a failed audit write rolls back the mutation.
create or replace function public.audit_speech_pronunciation_contribution()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.speech_pronunciation_audit (
      contribution_id, contribution_ref, actor_user_id, event_type, revision, detail_code
    ) values (
      new.id, new.id, new.contributor_user_id, 'SUBMITTED', new.revision,
      'CONTRIBUTOR_RIGHTS_ATTESTED'
    );
  elsif new.revision > old.revision then
    insert into public.speech_pronunciation_audit (
      contribution_id, actor_user_id, event_type, revision, detail_code
    ) values (
      new.id, new.contributor_user_id, 'RESUBMITTED', new.revision,
      'CONTRIBUTOR_RIGHTS_ATTESTED'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists speech_pronunciation_contribution_audit on public.speech_pronunciation_contributions;
create trigger speech_pronunciation_contribution_audit
after insert or update of revision on public.speech_pronunciation_contributions
for each row execute function public.audit_speech_pronunciation_contribution();

-- Per-user rolling-window quotas prevent authenticated accounts from flooding
-- native-speaker reviewers. This is SECURITY INVOKER and callable only by
-- service_role; the Edge Function is the only client of this RPC.
create or replace function public.consume_speech_pronunciation_quota(
  p_user_id uuid,
  p_action text
)
returns boolean
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  allowed boolean := false;
  window_expired boolean;
begin
  if p_user_id is null or p_action not in ('submit', 'review') then
    return false;
  end if;

  insert into public.speech_pronunciation_usage (
    user_id, window_started_at, submissions_count, reviews_count
  ) values (
    p_user_id,
    now(),
    case when p_action = 'submit' then 1 else 0 end,
    case when p_action = 'review' then 1 else 0 end
  )
  on conflict (user_id) do update
     set window_started_at = case
           when public.speech_pronunciation_usage.window_started_at <= now() - interval '1 hour'
             then now()
           else public.speech_pronunciation_usage.window_started_at
         end,
         submissions_count = case
           when public.speech_pronunciation_usage.window_started_at <= now() - interval '1 hour'
             then case when p_action = 'submit' then 1 else 0 end
           else public.speech_pronunciation_usage.submissions_count +
             case when p_action = 'submit' then 1 else 0 end
         end,
         reviews_count = case
           when public.speech_pronunciation_usage.window_started_at <= now() - interval '1 hour'
             then case when p_action = 'review' then 1 else 0 end
           else public.speech_pronunciation_usage.reviews_count +
             case when p_action = 'review' then 1 else 0 end
         end,
         updated_at = now()
   where public.speech_pronunciation_usage.window_started_at <= now() - interval '1 hour'
      or (p_action = 'submit' and public.speech_pronunciation_usage.submissions_count < 8)
      or (p_action = 'review' and public.speech_pronunciation_usage.reviews_count < 30)
  returning true into allowed;

  return coalesce(allowed, false);
end;
$$;

revoke all on function public.consume_speech_pronunciation_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_speech_pronunciation_quota(uuid, text) to service_role;

