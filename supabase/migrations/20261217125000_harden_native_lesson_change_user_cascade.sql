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
