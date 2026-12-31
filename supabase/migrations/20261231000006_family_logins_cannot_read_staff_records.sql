-- Any login in a school, parents and pupils included, could read payroll,
-- salaries, staff records and the school's money. A restrictive policy is ANDed
-- with the existing ones, so staff are unaffected. The parent and pupil screens
-- read none of these tables.

do $$
declare
  t text;
begin
  foreach t in array array[
    'asset_assignments', 'assets', 'audit_log', 'automated_message_logs',
    'budget_items', 'budgets', 'bursaries', 'expense_approvals', 'expenses',
    'inventory_alerts', 'inventory_transactions', 'leave_approvals',
    'leave_requests', 'meal_scan_logs', 'momo_disbursements', 'other_income',
    'payment_history', 'payment_plan_installments', 'payment_plans', 'payments',
    'payroll_deductions', 'payroll_history', 'payroll_records',
    'payroll_summaries', 'refund_requests', 'salary_payments',
    'scan_event_logs', 'sms_automations', 'sms_logs', 'sms_quota',
    'sms_templates', 'sms_triggers', 'sms_usage', 'staff', 'staff_attendance',
    'staff_reviews', 'staff_salaries', 'subscription_history',
    'subscription_payments'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists family_no_select on public.%I', t);
    execute format(
      'create policy family_no_select on public.%I as restrictive for select to authenticated using (not public.is_family_only())', t);
  end loop;
end $$;
