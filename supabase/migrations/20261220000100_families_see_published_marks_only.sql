-- Parents and pupils may read a mark only once the school has published it.
--
-- The existing select policy let a linked parent read every row, drafts
-- included. A restrictive policy narrows that without changing what staff see.
drop policy if exists "Families read published grades only" on public.grades;
create policy "Families read published grades only"
on public.grades
as restrictive
for select
to authenticated
using (public.is_staff_role() or status = 'published');
