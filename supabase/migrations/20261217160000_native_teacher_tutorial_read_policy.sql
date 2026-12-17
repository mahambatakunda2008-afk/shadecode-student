-- Allow the native learner app to read only published teacher tutorials
-- whose subject is present in that learner's own profile.
-- Content remains immutable after verification/publication; this policy is read-only.
grant select on table public.teacher_tutorials to authenticated;

drop policy if exists "learners read published tutorials for configured subjects" on public.teacher_tutorials;
create policy "learners read published tutorials for configured subjects"
on public.teacher_tutorials
for select
to authenticated
using (
  status = 'published'
  and (select auth.uid()) is not null
  and exists (
    select 1
    from public.profiles p
    cross join lateral unnest(p.subjects) as allowed_subject(subject_name)
    where p.id = (select auth.uid())
      and regexp_replace(lower(trim(allowed_subject.subject_name)), '[^[:alnum:]]+', ' ', 'g')
        = regexp_replace(lower(trim(teacher_tutorials.subject)), '[^[:alnum:]]+', ' ', 'g')
  )
);
