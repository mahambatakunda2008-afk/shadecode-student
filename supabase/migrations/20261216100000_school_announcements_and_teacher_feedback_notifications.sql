
-- Canonical school announcements, recipient snapshots, and private teacher-review feedback.

create table if not exists public.school_announcements (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.platform_institutions(id) on delete cascade,
  group_id uuid references public.platform_groups(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  priority text not null default 'normal' check (priority in ('normal','high','urgent')),
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists school_announcements_institution_published_idx
  on public.school_announcements (institution_id, published_at desc);
create index if not exists school_announcements_group_published_idx
  on public.school_announcements (group_id, published_at desc)
  where group_id is not null;

create table if not exists public.school_announcement_recipients (
  announcement_id uuid not null references public.school_announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (announcement_id, user_id)
);
create index if not exists school_announcement_recipients_user_unread_idx
  on public.school_announcement_recipients (user_id, delivered_at desc)
  where read_at is null;

alter table public.school_announcements enable row level security;
alter table public.school_announcement_recipients enable row level security;

drop policy if exists "Members read announcements addressed to them" on public.school_announcements;
create policy "Members read announcements addressed to them"
on public.school_announcements for select to authenticated
using (
  exists (
    select 1 from public.school_announcement_recipients r
    where r.announcement_id = school_announcements.id
      and r.user_id = (select auth.uid())
  )
);

drop policy if exists "Recipients read their announcement delivery state" on public.school_announcement_recipients;
create policy "Recipients read their announcement delivery state"
on public.school_announcement_recipients for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Recipients mark their announcement read" on public.school_announcement_recipients;
create policy "Recipients mark their announcement read"
on public.school_announcement_recipients for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke all on public.school_announcements from anon, authenticated;
grant select on public.school_announcements to authenticated;
revoke all on public.school_announcement_recipients from anon, authenticated;
grant select on public.school_announcement_recipients to authenticated;
grant update (read_at) on public.school_announcement_recipients to authenticated;

create or replace function public.publish_school_announcement(
  p_institution_id uuid,
  p_title text,
  p_body text,
  p_group_id uuid default null,
  p_priority text default 'normal'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_announcement_id uuid;
  v_role text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if char_length(btrim(coalesce(p_title,''))) not between 3 and 180 then
    raise exception 'Announcement title must be 3 to 180 characters';
  end if;
  if char_length(btrim(coalesce(p_body,''))) not between 1 and 8000 then
    raise exception 'Announcement body must be 1 to 8000 characters';
  end if;
  if coalesce(p_priority,'normal') not in ('normal','high','urgent') then
    raise exception 'Invalid announcement priority';
  end if;

  select membership_role into v_role
  from public.platform_institution_members
  where institution_id = p_institution_id
    and user_id = v_user_id
    and status = 'active';
  if v_role is null then raise exception 'Active institution membership required'; end if;

  if p_group_id is null then
    if v_role not in ('administrator','staff') then
      raise exception 'Only institution administrators or staff can publish institution-wide announcements';
    end if;
  else
    if not exists (
      select 1
      from public.platform_groups g
      join public.platform_group_members gm on gm.group_id = g.id
      where g.id = p_group_id
        and g.institution_id = p_institution_id
        and gm.user_id = v_user_id
        and gm.status = 'active'
        and gm.membership_role in ('teacher','administrator')
    ) and v_role not in ('administrator','staff') then
      raise exception 'Active teacher membership in the target group is required';
    end if;
  end if;

  insert into public.school_announcements
    (institution_id, group_id, author_id, title, body, priority)
  values
    (p_institution_id, p_group_id, v_user_id, btrim(p_title), btrim(p_body), coalesce(p_priority,'normal'))
  returning id into v_announcement_id;

  if p_group_id is null then
    insert into public.school_announcement_recipients (announcement_id, user_id)
    select v_announcement_id, im.user_id
    from public.platform_institution_members im
    where im.institution_id = p_institution_id
      and im.status = 'active'
      and im.user_id <> v_user_id
    on conflict do nothing;
  else
    insert into public.school_announcement_recipients (announcement_id, user_id)
    select v_announcement_id, gm.user_id
    from public.platform_group_members gm
    where gm.group_id = p_group_id
      and gm.status = 'active'
      and gm.user_id <> v_user_id
    on conflict do nothing;
  end if;
  return v_announcement_id;
end;
$$;

revoke all on function public.publish_school_announcement(uuid,text,text,uuid,text) from public, anon;
grant execute on function public.publish_school_announcement(uuid,text,text,uuid,text) to authenticated;

create or replace function public.notify_school_announcement_recipient()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.school_announcements%rowtype;
begin
  select * into a from public.school_announcements where id = new.announcement_id;
  if not found then return new; end if;
  insert into public.app_notifications
    (user_id, type, priority, title, body, href, expires_at, metadata, dedupe_key)
  values
    (new.user_id, 'announcement', a.priority, a.title, left(a.body, 900),
     '/announcements/' || a.id::text, a.published_at + interval '30 days',
     jsonb_build_object('announcementId', a.id, 'institutionId', a.institution_id, 'groupId', a.group_id),
     'school-announcement:' || a.id::text || ':' || new.user_id::text)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

revoke all on function public.notify_school_announcement_recipient() from public, anon, authenticated;
drop trigger if exists school_announcement_recipient_notify on public.school_announcement_recipients;
create trigger school_announcement_recipient_notify
after insert on public.school_announcement_recipients
for each row execute function public.notify_school_announcement_recipient();

create or replace function public.notify_teacher_tutorial_review_author()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_author_id uuid;
  v_title text;
  v_body text;
begin
  select author_id into v_author_id from public.teacher_tutorials where id = new.tutorial_id;
  if v_author_id is null or v_author_id = new.reviewer_id then return new; end if;

  v_title := case new.verdict
    when 'verified' then 'Your tutorial was verified'
    when 'changes_requested' then 'Your tutorial needs changes'
    when 'rejected' then 'Your tutorial was not approved'
    else 'Your tutorial received feedback'
  end;
  v_body := case new.verdict
    when 'verified' then 'A reviewer verified your tutorial.'
    when 'changes_requested' then 'A reviewer requested changes to your tutorial.'
    when 'rejected' then 'A reviewer did not approve your tutorial.'
    else 'A reviewer left feedback on your tutorial.'
  end;
  if nullif(btrim(coalesce(new.note,'')), '') is not null then
    v_body := v_body || ' Note: ' || left(btrim(new.note), 700);
  end if;

  insert into public.app_notifications
    (user_id, type, priority, title, body, href, expires_at, metadata, dedupe_key)
  values
    (v_author_id, 'teacher_feedback',
     case when new.verdict = 'changes_requested' then 'high' else 'normal' end,
     v_title, v_body, '/tutorials/' || new.tutorial_id::text,
     now() + interval '30 days',
     jsonb_build_object('tutorialId', new.tutorial_id, 'reviewId', new.id, 'verdict', new.verdict, 'version', new.tutorial_version),
     'teacher-feedback:' || new.id::text)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

revoke all on function public.notify_teacher_tutorial_review_author() from public, anon, authenticated;
drop trigger if exists teacher_tutorial_review_notify_author on public.teacher_tutorial_reviews;
create trigger teacher_tutorial_review_notify_author
after insert on public.teacher_tutorial_reviews
for each row execute function public.notify_teacher_tutorial_review_author();

create or replace function public.sync_announcement_recipient_read_state()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.read_at is not distinct from old.read_at then return new; end if;
  if nullif(new.metadata->>'announcementId','') is not null then
    update public.school_announcement_recipients
    set read_at = new.read_at
    where announcement_id::text = new.metadata->>'announcementId'
      and user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_announcement_recipient_read_state() from public, anon, authenticated;
drop trigger if exists app_notification_sync_announcement_read on public.app_notifications;
create trigger app_notification_sync_announcement_read
after update of read_at on public.app_notifications
for each row
when (new.read_at is distinct from old.read_at)
execute function public.sync_announcement_recipient_read_state();
