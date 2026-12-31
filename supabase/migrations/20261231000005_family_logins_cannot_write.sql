-- Parent and pupil logins could add, change and delete school records (fees,
-- payments, marks, salaries...) because many policies only checked the school.
-- A restrictive policy is ANDed with the existing ones, so staff are unaffected
-- and reading does not change. Parents and pupils keep writing what the app
-- needs: messages, canteen orders, paper answers, feedback and reports.

create or replace function public.is_family_only()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.users u
    where u.auth_id = auth.uid()
      and u.role in ('parent', 'student')
      and not exists (
        select 1 from public.user_roles ur
        where ur.user_id = u.id and ur.role::text not in ('parent', 'student')
      )
  );
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'assessment_sittings', 'asset_assignments', 'assets', 'auto_planner_config',
    'automated_message_logs', 'behavior_logs', 'budget_items', 'bursaries',
    'canteen_items', 'clearance_records', 'co_curricular_activities',
    'dropout_interventions', 'exam_scores', 'exams', 'expense_approvals',
    'fee_adjustments', 'fee_payments', 'fee_structure', 'health_visits',
    'homework_submissions', 'inventory_alerts', 'leave_approvals',
    'leave_requests', 'lesson_plan_generations', 'lesson_plans', 'library_books',
    'library_checkouts', 'library_issues', 'meal_scan_logs', 'other_income',
    'payment_history', 'payment_plan_installments', 'payment_plans', 'payments',
    'payroll_deductions', 'payroll_history', 'payroll_records',
    'payroll_summaries', 'promotion_history', 'receipts', 'report_templates',
    'requirement_items', 'salary_payments', 'scan_event_logs', 'scheme_of_work',
    'sms_automations', 'sms_logs', 'sms_quota', 'sms_templates', 'sms_triggers',
    'sms_usage', 'staff', 'staff_attendance', 'staff_reviews', 'student_conduct',
    'student_enrollments', 'student_fees', 'student_promotions',
    'student_requirements', 'student_transfers', 'subject_allocations',
    'syllabus', 'syllabus_timeline', 'teacher_substitutions',
    'teacher_timetable', 'timetable_constraints', 'timetable_slots',
    'transport_routes', 'transport_students', 'uneb_candidates',
    'uneb_remittances'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists family_no_insert on public.%I', t);
    execute format('drop policy if exists family_no_update on public.%I', t);
    execute format('drop policy if exists family_no_delete on public.%I', t);
    execute format(
      'create policy family_no_insert on public.%I as restrictive for insert to authenticated with check (not public.is_family_only())', t);
    execute format(
      'create policy family_no_update on public.%I as restrictive for update to authenticated using (not public.is_family_only())', t);
    execute format(
      'create policy family_no_delete on public.%I as restrictive for delete to authenticated using (not public.is_family_only())', t);
  end loop;
end $$;
