-- Close the holes found in the 2026-12-24 readiness review.
-- Safe to run more than once.
-- BEFORE APPLYING: check the database's Postgres image version. On some Supabase
-- 17.6.1.x images (seen on 17.6.1.106) a signed-out call to a function it may
-- not execute crashes the server (supabase/postgres issue 2366). 17.6.1.121 and
-- later are reported to return a normal "permission denied".

-- 1. users: a school admin manages their own school's rows only. The old policy
--    checked who the caller was and never which school the row belonged to.
drop policy if exists "Admin users write" on public.users;
create policy "Admin users write" on public.users
  for all to authenticated
  using (
    public.is_super_admin()
    or (school_id = public.my_school_id() and public.is_school_admin(public.my_school_id()))
  )
  with check (
    public.is_super_admin()
    or (
      school_id = public.my_school_id()
      and public.is_school_admin(public.my_school_id())
      and role <> 'super_admin'
    )
  );

-- Permissive policies are OR-ed together, so the narrower ones must refuse
-- super_admin as well or they reopen what the policy above closes.
drop policy if exists "School admins insert users" on public.users;
create policy "School admins insert users" on public.users
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      school_id = public.my_school_id()
      and public.is_school_admin(public.my_school_id())
      and role <> 'super_admin'
    )
  );

drop policy if exists "School admins manage user_roles" on public.user_roles;
create policy "School admins manage user_roles" on public.user_roles
  for all to authenticated
  using (
    user_id in (select u.id from public.users u where u.school_id = public.my_school_id() and public.is_school_admin())
    and (role::text <> 'super_admin' or public.is_super_admin())
  )
  with check (
    user_id in (select u.id from public.users u where u.school_id = public.my_school_id() and public.is_school_admin())
    and (role::text <> 'super_admin' or public.is_super_admin())
  );

-- 2. Server-only tables: the API writes these with the service key.
drop policy if exists "password_reset_tokens_insert" on public.password_reset_tokens;
drop policy if exists "Anyone can request OTP" on public.otps;
drop policy if exists "Schools insert SMS logs" on public.sms_logs; -- sms_logs_all covers own school

drop policy if exists "course_classes_insert" on public.course_classes;
drop policy if exists "course_classes_select" on public.course_classes;
create policy "course_classes_select" on public.course_classes
  for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.school_id = public.my_school_id()));
create policy "course_classes_insert" on public.course_classes
  for insert to authenticated
  with check (
    public.is_school_admin(public.my_school_id())
    and exists (select 1 from public.courses c where c.id = course_id and c.school_id = public.my_school_id())
  );

drop policy if exists "Super admins manage exchange rates" on public.exchange_rates;
create policy "Super admins manage exchange rates" on public.exchange_rates
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "Super admins read rate limit alerts" on public.rate_limit_alerts;
create policy "Super admins read rate limit alerts" on public.rate_limit_alerts
  for select to authenticated using (public.is_super_admin());

-- 3. schools: plan and billing columns belong to the server. SECURITY INVOKER,
--    so server-side definer functions and the service key are unaffected.
create or replace function public.schools_guard_billing_columns()
returns trigger language plpgsql set search_path = public as $$
declare
  col text;
begin
  if current_user not in ('anon', 'authenticated') or public.is_super_admin() then
    return new;
  end if;
  foreach col in array array[
    'subscription_plan', 'subscription_status', 'subscription_ends_at', 'trial_ends_at',
    'stripe_customer_id', 'stripe_subscription_id', 'paypal_subscription_id',
    'last_payment_at', 'next_payment_date', 'price_per_student', 'payment_frequency',
    'sms_quota_monthly', 'admin_users_allowed', 'lifetime_license', 'source_code_license',
    'white_label', 'on_premise', 'custom_features', 'is_tester', 'scheduled_plan',
    'scheduled_plan_change_at', 'billing_mode', 'school_size_band'
  ] loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception 'Billing field % can only be changed by SkoolMate', col using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists schools_guard_billing_columns_trg on public.schools;
create trigger schools_guard_billing_columns_trg
  before update on public.schools
  for each row execute function public.schools_guard_billing_columns();

-- 4. Privileged functions the browser never calls: server only.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'reconcile_pending_mobile_payment', 'increment_sms_usage', 'increment_promo_redemption',
        'approve_timetable_entries', 'replace_timetable_schedule', 'check_rate_limit',
        'student_fee_balance', 'get_sms_quota', 'ci_schema_inventory', 'ci_policy_inventory'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- The fees screen calls this one, so keep it and check the caller's school.
create or replace function public.next_receipt_number(p_school_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_num integer;
begin
  if auth.uid() is not null
     and p_school_id is distinct from public.my_school_id()
     and not public.is_super_admin() then
    raise exception 'Not your school' using errcode = '42501';
  end if;
  insert into receipt_counters as rc (school_id, last_number)
  values (p_school_id, 1)
  on conflict (school_id) do update set last_number = rc.last_number + 1
  returning last_number into v_num;
  return 'RCP-' || lpad(v_num::text, 6, '0');
end $$;
revoke execute on function public.next_receipt_number(uuid) from public, anon;
grant execute on function public.next_receipt_number(uuid) to authenticated, service_role;

-- 5. Views ran with their owner's rights and ignored row security.
alter view public.school_entitlements set (security_invoker = true);
alter view public.locked_terms set (security_invoker = true);
revoke all on public.school_entitlements, public.locked_terms from anon;

-- 6. school-logos: public to read, writable only by that school's admins.
--    Paths in use: <id>-..., school-<id>-..., signature-<id>-..., schools/<id>/...
create or replace function public.can_write_school_logo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() or exists (
    select 1 from public.users u
    where u.auth_id = auth.uid()
      and u.role in ('school_admin', 'headmaster', 'admin')
      and (
        p_name like u.school_id::text || '-%'
        or p_name like 'school-' || u.school_id::text || '-%'
        or p_name like 'signature-' || u.school_id::text || '-%'
        or p_name like 'schools/' || u.school_id::text || '/%'
      )
  )
$$;
drop policy if exists "Allow authenticated users to upload school logos" on storage.objects;
drop policy if exists "Allow authenticated users to update school logos" on storage.objects;
drop policy if exists "Authenticated can delete school logos" on storage.objects;
create policy "Allow authenticated users to upload school logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'school-logos' and public.can_write_school_logo(name));
create policy "Allow authenticated users to update school logos" on storage.objects
  for update to authenticated
  using (bucket_id = 'school-logos' and public.can_write_school_logo(name))
  with check (bucket_id = 'school-logos' and public.can_write_school_logo(name));
create policy "Authenticated can delete school logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'school-logos' and public.can_write_school_logo(name));

-- 7. Marks: no score above its maximum (old rows are not re-checked) ...
alter table public.grades drop constraint if exists grades_score_within_max;
alter table public.grades add constraint grades_score_within_max
  check (score >= 0 and score <= coalesce(max_score, 100)) not valid;

--    ... and a teacher writes drafts for their own subjects. Approval and
--    publishing go through /api/grades/workflow, which uses the service key.
create or replace function public.grades_guard_teacher()
returns trigger language plpgsql set search_path = public as $$
declare v_me uuid;
begin
  if current_user not in ('anon', 'authenticated') or not public.is_class_scoped_role()
     or exists (
       select 1 from public.my_roles() r
       where r::text in ('super_admin', 'school_admin', 'headmaster', 'admin', 'dean_of_studies')
     ) then
    return new;
  end if;

  v_me := public.my_user_id();
  if not exists (select 1 from public.classes c where c.id = new.class_id and c.class_teacher_id = v_me)
     and not exists (
       select 1 from public.teacher_subjects ts
       where ts.teacher_id = v_me and ts.class_id = new.class_id and ts.subject_id = new.subject_id
     ) then
    raise exception 'You are not assigned to this subject in this class' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.status, 'draft') not in ('draft', 'submitted') then
      raise exception 'Only the head teacher or DOS can approve or publish marks' using errcode = '42501';
    end if;
  elsif old.status in ('approved', 'published') then
    raise exception 'These marks are already approved. Ask the head teacher to reopen them.' using errcode = '42501';
  elsif coalesce(new.status, 'draft') not in ('draft', 'submitted') then
    raise exception 'Only the head teacher or DOS can approve or publish marks' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists grades_guard_teacher_trg on public.grades;
create trigger grades_guard_teacher_trg
  before insert or update on public.grades
  for each row execute function public.grades_guard_teacher();

-- 8. Onboarding could insert the default day twice, doubling every period.
--    Remove exact copies (keeping the oldest), then stop it happening again.
delete from public.timetable_slots a
  using public.timetable_slots b
  where a.school_id = b.school_id
    and a.order_number = b.order_number
    and a.name = b.name
    and a.start_time = b.start_time
    and a.end_time = b.end_time
    and (a.created_at, a.id) > (b.created_at, b.id)
    and not exists (select 1 from public.timetable_constraints c where c.slot_id = a.id);
do $$
begin
  if not exists (
    select 1 from public.timetable_slots
    group by school_id, order_number having count(*) > 1
  ) then
    create unique index if not exists timetable_slots_school_order_key
      on public.timetable_slots (school_id, order_number);
  else
    raise notice 'timetable_slots still has clashing periods; fix them, then add the unique index';
  end if;
end $$;
