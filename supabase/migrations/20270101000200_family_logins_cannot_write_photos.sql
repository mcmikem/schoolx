-- Parent and pupil logins do not add, change or remove files in student-photos.
-- Restrictive policies are ANDed with the existing ones, so staff are unaffected.
drop policy if exists family_no_photo_insert on storage.objects;
create policy family_no_photo_insert on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> 'student-photos' or not public.is_family_only());

drop policy if exists family_no_photo_update on storage.objects;
create policy family_no_photo_update on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> 'student-photos' or not public.is_family_only())
  with check (bucket_id <> 'student-photos' or not public.is_family_only());

drop policy if exists family_no_photo_delete on storage.objects;
create policy family_no_photo_delete on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id <> 'student-photos' or not public.is_family_only());
