-- Compact, account-scoped topic manifest. Lesson bodies are never returned here.
create or replace function public.get_native_lesson_topic_manifest(
  p_subject_id uuid,
  p_limit integer default 501
)
returns table (
  topic text,
  lesson_count bigint,
  estimated_bytes bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    l.topic,
    count(*)::bigint as lesson_count,
    coalesce(sum(octet_length(
      coalesce(l.title, '') || coalesce(l.description, '') || l.blocks::text
    )), 0)::bigint as estimated_bytes
  from public.learn_lessons l
  where l.user_id = (select auth.uid())
    and l.subject_id = p_subject_id
    and l.topic is not null
    and btrim(l.topic) <> ''
  group by l.topic
  order by lower(l.topic), l.topic
  limit least(greatest(coalesce(p_limit, 501), 1), 501);
$$;

revoke all on function public.get_native_lesson_topic_manifest(uuid, integer) from public, anon;
grant execute on function public.get_native_lesson_topic_manifest(uuid, integer) to authenticated;
