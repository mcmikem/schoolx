-- Photos are read through /api/media with the viewer's login. Apply only after
-- that code is live. Staff see their school's photos; parents and pupils see
-- their own children's.
update storage.buckets set public = false where id = 'student-photos';

drop policy if exists "Allow public to view student photos" on storage.objects;
drop policy if exists "School users view student photos" on storage.objects;
create policy "School users view student photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'student-photos'
    and (
      public.is_super_admin()
      or (
        (storage.foldername(name))[1] = public.my_school_id()::text
        and (
          not public.is_family_only()
          or exists (
            select 1
            from public.students s,
                 lateral (values (s.photo_url), (s.passport_photo_url)) as u(url)
            where s.id in (select public.my_student_ids())
              and right(split_part(u.url, '?', 1), length('/student-photos/' || objects.name))
                  = '/student-photos/' || objects.name
          )
        )
      )
    )
  );
