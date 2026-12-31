-- Things the application already asks the database for, and was refused.
-- Additive only: no data is changed or removed.

-- Deleting a fee adjustment records who did it.
alter table public.fee_adjustments
  add column if not exists deleted_by uuid references public.users(id) on delete set null;

-- Payment webhooks claim an event by marking it 'processing'.
alter table public.webhook_events drop constraint if exists webhook_events_status_check;
alter table public.webhook_events
  add constraint webhook_events_status_check
  check (status in ('received', 'processing', 'processed', 'failed'));

-- student_enrollments could be written but never read back.
drop policy if exists student_enrollments_select on public.student_enrollments;
create policy student_enrollments_select on public.student_enrollments
  for select to authenticated
  using (
    (
      public.is_staff_role()
      and student_id in (select id from public.students where school_id = public.my_school_id())
    )
    or student_id in (select public.my_student_ids())
    or public.is_super_admin()
  );

-- Pictures on notices. Public like the other picture buckets, because parents
-- and pupils open them by address. Staff add them under their school's folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notices', 'notices', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "School staff add notice pictures" on storage.objects;
create policy "School staff add notice pictures" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'notices'
    and (
      (public.is_staff_role() and (storage.foldername(name))[1] = public.my_school_id()::text)
      or public.is_super_admin()
    )
  );

drop policy if exists "School staff remove notice pictures" on storage.objects;
create policy "School staff remove notice pictures" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'notices'
    and (
      (public.is_staff_role() and (storage.foldername(name))[1] = public.my_school_id()::text)
      or public.is_super_admin()
    )
  );
