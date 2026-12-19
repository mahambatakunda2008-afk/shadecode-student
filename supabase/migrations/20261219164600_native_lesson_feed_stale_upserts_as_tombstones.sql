-- Historical change rows must remain consumable after a later delete or subject move.
-- The join to the current lesson row can be NULL for earlier upsert events;
-- expose those as tombstones so native clients never stall on a missing payload.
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
    (c.deleted or l.id is null) as deleted,
    case when c.deleted or l.id is null then null else jsonb_build_object(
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
