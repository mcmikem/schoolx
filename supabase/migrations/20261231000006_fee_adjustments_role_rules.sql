-- Fee adjustments (discounts and penalties) and student enrollments could be
-- changed by any staff login, and every login in a school could read every
-- pupil's adjustments: the rules only asked "same school?".
--
-- Permissive policies are OR-ed together, so one leftover rule keeps the door
-- open. The names differ between databases; drop every permissive one. The
-- restrictive family_no_* rules from 20261231000005 stay.
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('fee_adjustments', 'student_enrollments')
      and permissive = 'PERMISSIVE'
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.fee_adjustments enable row level security;
alter table public.student_enrollments enable row level security;

-- Staff read the school's adjustments; a parent or pupil reads only their own.
create policy fee_adjustments_select on public.fee_adjustments
  for select to authenticated
  using (
    (school_id = public.my_school_id() and public.is_staff_role())
    or student_id in (select public.my_student_ids())
    or public.is_super_admin()
  );

-- Writing follows the same people who may record fees and payments.
create policy fee_adjustments_write on public.fee_adjustments
  for all to authenticated
  using (public.can_manage_fees(school_id))
  with check (
    public.can_manage_fees(school_id)
    and student_id in (select s.id from public.students s where s.school_id = fee_adjustments.school_id)
  );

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

-- The Enrollments screen is a settings screen: headteacher and school admins.
create policy student_enrollments_write on public.student_enrollments
  for all to authenticated
  using (
    public.is_super_admin()
    or (
      (public.is_school_admin() or public.has_any_role(array['admin', 'headmaster', 'school_admin']::public.app_role[]))
      and student_id in (select id from public.students where school_id = public.my_school_id())
    )
  )
  with check (
    public.is_super_admin()
    or (
      (public.is_school_admin() or public.has_any_role(array['admin', 'headmaster', 'school_admin']::public.app_role[]))
      and student_id in (select id from public.students where school_id = public.my_school_id())
      and class_id in (select id from public.classes where school_id = public.my_school_id())
    )
  );
