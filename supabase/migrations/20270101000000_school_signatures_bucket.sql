-- Signatures get their own bucket, read through /api/media with the viewer's
-- login. School staff read their own school's files; school admins write them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-signatures', 'school-signatures', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "School staff read signatures" on storage.objects;
create policy "School staff read signatures" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'school-signatures'
    and (
      public.is_super_admin()
      or (
        not public.is_family_only()
        and (
          name like public.my_school_id()::text || '-%'
          or name like 'signature-' || public.my_school_id()::text || '-%'
        )
      )
    )
  );

drop policy if exists "School admins add signatures" on storage.objects;
create policy "School admins add signatures" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'school-signatures' and public.can_write_school_logo(name));

drop policy if exists "School admins replace signatures" on storage.objects;
create policy "School admins replace signatures" on storage.objects
  for update to authenticated
  using (bucket_id = 'school-signatures' and public.can_write_school_logo(name))
  with check (bucket_id = 'school-signatures' and public.can_write_school_logo(name));

drop policy if exists "School admins remove signatures" on storage.objects;
create policy "School admins remove signatures" on storage.objects
  for delete to authenticated
  using (bucket_id = 'school-signatures' and public.can_write_school_logo(name));
