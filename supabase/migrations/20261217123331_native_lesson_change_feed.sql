-- Durable, per-learner lesson change feed for bounded incremental offline sync.
-- A per-user transaction advisory lock makes revision order follow transaction
-- commit order for that learner, preventing a later page from skipping a
-- transaction that allocated an earlier sequence value but committed later.
create table if not exists public.native_lesson_changes (
  revision bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  lesson_id uuid not null,
  deleted boolean not null default false,
  changed_at timestamptz not null default now()
);

create index if not exists native_lesson_changes_user_subject_revision_idx
  on public.native_lesson_changes(user_id, subject_id, revision);

alter table public.native_lesson_changes enable row level security;
drop policy if exists native_lesson_changes_owner_select on public.native_lesson_changes;
create policy native_lesson_changes_owner_select
  on public.native_lesson_changes
  for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.native_lesson_changes from anon;
grant select on public.native_lesson_changes to authenticated;

create schema if not exists private;

create or replace function private.record_native_lesson_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  if tg_op = 'DELETE' then
    v_user_id := old.user_id;
    -- Account deletion cascades through lessons. Do not create a new feed row
    -- for an auth user whose parent row is already being removed.
    if not exists (select 1 from auth.users where id = v_user_id) then
      return old;
    end if;
    if auth.uid() is not null and auth.uid() is distinct from v_user_id then
      raise exception 'Lesson change ownership mismatch';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
    insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
    values(old.user_id, old.subject_id, old.id, true);
    return old;
  end if;

  if tg_op = 'UPDATE'
     and (old.user_id is distinct from new.user_id
       or old.subject_id is distinct from new.subject_id) then
    v_user_id := old.user_id;
    if exists (select 1 from auth.users where id = v_user_id) then
      if auth.uid() is not null and auth.uid() is distinct from v_user_id then
        raise exception 'Lesson change ownership mismatch';
      end if;
      perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
      insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
      values(old.user_id, old.subject_id, old.id, true);
    end if;
  end if;

  v_user_id := new.user_id;
  if not exists (select 1 from auth.users where id = v_user_id) then
    return new;
  end if;
  if auth.uid() is not null and auth.uid() is distinct from v_user_id then
    raise exception 'Lesson change ownership mismatch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  insert into public.native_lesson_changes(user_id, subject_id, lesson_id, deleted)
  values(new.user_id, new.subject_id, new.id, false);
  return new;
end;
$$;
revoke all on function private.record_native_lesson_change() from public, anon, authenticated;

drop trigger if exists learn_lessons_record_native_change on public.learn_lessons;
create trigger learn_lessons_record_native_change
after insert or update or delete on public.learn_lessons
for each row execute function private.record_native_lesson_change();

create or replace function public.get_native_lesson_changes(
  p_subject_id uuid,
  p_after_revision bigint default 0,
  p_limit integer default 100
)
returns table (
  revision bigint,
  lesson_id uuid,
  deleted boolean,
  lesson jsonb
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    c.revision,
    c.lesson_id,
    c.deleted,
    case when c.deleted then null else jsonb_build_object(
      'id', l.id,
      'subject_id', l.subject_id,
      'topic', l.topic,
      'title', l.title,
      'description', l.description,
      'difficulty', l.difficulty,
      'blocks', l.blocks,
      'progress', l.progress,
      'updated_at', l.updated_at
    ) end as lesson
  from public.native_lesson_changes c
  left join public.learn_lessons l
    on l.id = c.lesson_id
   and l.user_id = c.user_id
   and l.subject_id = c.subject_id
  where c.user_id = (select auth.uid())
    and c.subject_id = p_subject_id
    and c.revision > greatest(coalesce(p_after_revision, 0), 0)
  order by c.revision asc
  limit least(greatest(coalesce(p_limit, 100), 1), 200);
$$;

revoke all on function public.get_native_lesson_changes(uuid, bigint, integer) from public, anon;
grant execute on function public.get_native_lesson_changes(uuid, bigint, integer) to authenticated;

-- Capture a baseline before the first full snapshot. Changes committed after
-- this watermark are replayed by the next incremental sync.
create or replace function public.get_native_lesson_change_watermark(p_subject_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(max(revision), 0)
  from public.native_lesson_changes
  where user_id = (select auth.uid())
    and subject_id = p_subject_id;
$$;

revoke all on function public.get_native_lesson_change_watermark(uuid) from public, anon;
grant execute on function public.get_native_lesson_change_watermark(uuid) to authenticated;
