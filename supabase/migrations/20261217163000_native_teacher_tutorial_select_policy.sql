-- Consolidate tutorial SELECT access into one permissive policy.
-- Authors and reviewers retain their existing access; learners receive only
-- published tutorials whose subject is present in their own profile.
drop policy if exists "authors read own tutorials" on public.teacher_tutorials;
drop policy if exists "reviewers read submitted tutorials" on public.teacher_tutorials;
drop policy if exists "learners read published tutorials for configured subjects" on public.teacher_tutorials;

create policy "authorized users read teacher tutorials"
on public.teacher_tutorials
for select
to authenticated
using (
  author_id = (select auth.uid())
  or has_role((select auth.uid()), 'teacher'::text)
  or has_role((select auth.uid()), 'admin'::text)
  or (
    status = 'published'
    and (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles p
      cross join lateral unnest(p.subjects) as allowed_subject(subject_name)
      where p.id = (select auth.uid())
        and btrim(regexp_replace(lower(trim(allowed_subject.subject_name)), '[^[:alnum:]]+', ' ', 'g'))
          = btrim(regexp_replace(lower(trim(teacher_tutorials.subject)), '[^[:alnum:]]+', ' ', 'g'))
    )
  )
);
