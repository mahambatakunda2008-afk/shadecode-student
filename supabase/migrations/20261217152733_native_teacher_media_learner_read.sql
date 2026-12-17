-- Keep teacher media private while allowing learners to read assets
-- only when they belong to a published tutorial in the learner's subjects.

drop policy if exists "authors and reviewers read teacher media" on storage.objects;

create policy "authorized users read teacher media"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'teacher-media'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or has_role((select auth.uid()), 'admin')
    or (
      has_role((select auth.uid()), 'teacher')
      and exists (
        select 1
        from public.teacher_tutorials t
        where t.id::text = (storage.foldername(objects.name))[2]
          and t.status in ('in_review', 'verified', 'published')
      )
    )
    or exists (
      select 1
      from public.teacher_tutorials t
      join public.profiles p on p.id = (select auth.uid())
      cross join lateral unnest(p.subjects) as allowed_subject(subject_name)
      where t.id::text = (storage.foldername(objects.name))[2]
        and t.author_id::text = (storage.foldername(objects.name))[1]
        and t.status = 'published'
        and btrim(regexp_replace(lower(trim(allowed_subject.subject_name)), '[^[:alnum:]]+', ' ', 'g'))
          = btrim(regexp_replace(lower(trim(t.subject)), '[^[:alnum:]]+', ' ', 'g'))
    )
  )
);

comment on policy "authorized users read teacher media" on storage.objects is
  'Allows tutorial authors, teachers, and admins to read their existing media; learners may read only media attached to a published tutorial authored in that storage folder and matching one of their configured subjects. No learner write access.';
