-- Contract check for the native exam -> revision queue transaction boundary.
-- Run with psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/native_exam_revision_queue_handoff.test.sql
begin;
do $$
declare
  v_definition text;
begin
  select pg_get_functiondef('public.complete_native_exam_attempt(uuid,uuid,text,text,jsonb,jsonb,text,numeric,numeric,numeric,integer,uuid)'::regprocedure)
    into v_definition;
  if position('insert into public.revision_queue' in lower(v_definition)) = 0 then
    raise exception 'Native exam completion does not enqueue weak topics';
  end if;
  if position('revision_queue_user_topic_subject_unique' in lower(v_definition)) = 0 then
    raise exception 'Revision queue handoff is not conflict-safe';
  end if;
  if position('evidence.value->>''percentage''' in lower(v_definition)) = 0
     or position('< 50' in lower(v_definition)) = 0 then
    raise exception 'Revision queue handoff is missing the established weak-topic threshold';
  end if;
  if position('return jsonb_build_object(''recorded'',false' in lower(v_definition)) = 0 then
    raise exception 'Idempotent duplicate-attempt return is missing';
  end if;
end $$;
rollback;
