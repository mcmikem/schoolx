-- A parent or pupil login could read other children's health, discipline, exam
-- and fee balance records, because many policies only checked the school. On
-- every table that names a pupil, family logins now see their own children
-- only. A restrictive policy is ANDed with the existing ones, so staff are
-- unaffected.

do $$
declare
  t text;
  unaddressed text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables x using (table_schema, table_name)
    where c.table_schema = 'public' and x.table_type = 'BASE TABLE' and c.column_name = 'student_id'
  loop
    -- Messages and notices to a parent need not be about one child.
    unaddressed := case when t in ('parent_messages', 'parent_notifications') then 'student_id is null or ' else '' end;
    execute format('drop policy if exists family_own_children on public.%I', t);
    execute format(
      'create policy family_own_children on public.%I as restrictive for select to authenticated using (not public.is_family_only() or %s student_id in (select public.my_student_ids()))',
      t, unaddressed);
  end loop;
end $$;

-- The school's outgoing message log carries other families' phone numbers.
-- The parent screens use parent_messages, not this table.
drop policy if exists family_no_select on public.messages;
create policy family_no_select on public.messages
  as restrictive for select to authenticated using (not public.is_family_only());
