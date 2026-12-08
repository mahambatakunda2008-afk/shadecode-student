create table if not exists public.lesson_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.learn_lessons(id) on delete cascade,
  content text not null default '',
  updated_at timestamptz not null default now(),
  constraint lesson_notes_user_lesson_pk primary key (user_id, lesson_id),
  constraint lesson_notes_content_size check (octet_length(content) <= 200000)
);

alter table public.lesson_notes enable row level security;

drop policy if exists "Users can read their own lesson notes" on public.lesson_notes;
create policy "Users can read their own lesson notes"
  on public.lesson_notes for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own lesson notes" on public.lesson_notes;
create policy "Users can create their own lesson notes"
  on public.lesson_notes for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own lesson notes" on public.lesson_notes;
create policy "Users can update their own lesson notes"
  on public.lesson_notes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own lesson notes" on public.lesson_notes;
create policy "Users can delete their own lesson notes"
  on public.lesson_notes for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.lesson_notes from anon, authenticated;
