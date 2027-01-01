-- Gate payroll, finance, leave and review records on the job the person does,
-- and let pupils open the exam papers assigned to them.
--
-- The restrictive family_* policies from earlier migrations stay in place.

-- True when the caller belongs to the school and wears one of these hats,
-- either as their primary role or as an extra one in user_roles.
CREATE OR REPLACE FUNCTION public.holds_school_role(p_school_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR (
    p_school_id = public.my_school_id()
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_id = auth.uid()
        AND u.is_active IS NOT FALSE
        AND (
          u.role = ANY (p_roles)
          OR EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = u.id AND ur.role::text = ANY (p_roles)
          )
        )
    )
  );
$$;

-- Payroll: administrators, head and bursar manage it; staff see their own.
DROP POLICY IF EXISTS "salary_payments_school" ON public.salary_payments;
DROP POLICY IF EXISTS "salary_payments_manage" ON public.salary_payments;
CREATE POLICY "salary_payments_manage" ON public.salary_payments FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));
DROP POLICY IF EXISTS "salary_payments_own" ON public.salary_payments;
CREATE POLICY "salary_payments_own" ON public.salary_payments FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

DROP POLICY IF EXISTS "School users payroll_records all" ON public.payroll_records;
DROP POLICY IF EXISTS "payroll_records_manage" ON public.payroll_records;
CREATE POLICY "payroll_records_manage" ON public.payroll_records FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));
DROP POLICY IF EXISTS "payroll_records_own" ON public.payroll_records;
CREATE POLICY "payroll_records_own" ON public.payroll_records FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

DROP POLICY IF EXISTS "School users payroll_summaries all" ON public.payroll_summaries;
DROP POLICY IF EXISTS "payroll_summaries_manage" ON public.payroll_summaries;
CREATE POLICY "payroll_summaries_manage" ON public.payroll_summaries FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));

DROP POLICY IF EXISTS "School users payroll_deductions all" ON public.payroll_deductions;
DROP POLICY IF EXISTS "payroll_deductions_manage" ON public.payroll_deductions;
CREATE POLICY "payroll_deductions_manage" ON public.payroll_deductions FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));
DROP POLICY IF EXISTS "payroll_deductions_own" ON public.payroll_deductions;
CREATE POLICY "payroll_deductions_own" ON public.payroll_deductions FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

DROP POLICY IF EXISTS "School users payroll_history all" ON public.payroll_history;
DROP POLICY IF EXISTS "payroll_history_manage" ON public.payroll_history;
CREATE POLICY "payroll_history_manage" ON public.payroll_history FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));
DROP POLICY IF EXISTS "payroll_history_own" ON public.payroll_history;
CREATE POLICY "payroll_history_own" ON public.payroll_history FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

DROP POLICY IF EXISTS "staff_salaries_staff_read_admin_write" ON public.staff_salaries;
DROP POLICY IF EXISTS "staff_salaries_manage" ON public.staff_salaries;
CREATE POLICY "staff_salaries_manage" ON public.staff_salaries FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));
DROP POLICY IF EXISTS "staff_salaries_own" ON public.staff_salaries;
CREATE POLICY "staff_salaries_own" ON public.staff_salaries FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

DROP POLICY IF EXISTS "expense_approvals_school" ON public.expense_approvals;
DROP POLICY IF EXISTS "expense_approvals_manage" ON public.expense_approvals;
CREATE POLICY "expense_approvals_manage" ON public.expense_approvals FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','bursar']));

-- Fee-side records: the same people who manage fees.
DROP POLICY IF EXISTS "bursaries_school_all" ON public.bursaries;
DROP POLICY IF EXISTS "bursaries_select" ON public.bursaries;
CREATE POLICY "bursaries_select" ON public.bursaries FOR SELECT TO authenticated
  USING (
    public.can_manage_fees(school_id)
    OR (school_id = public.my_school_id() AND student_id IN (SELECT public.my_student_ids()))
  );
DROP POLICY IF EXISTS "bursaries_write" ON public.bursaries;
CREATE POLICY "bursaries_write" ON public.bursaries FOR ALL TO authenticated
  USING (public.can_manage_fees(school_id))
  WITH CHECK (public.can_manage_fees(school_id));

DROP POLICY IF EXISTS "School users receipts all" ON public.receipts;
DROP POLICY IF EXISTS "receipts_select" ON public.receipts;
CREATE POLICY "receipts_select" ON public.receipts FOR SELECT TO authenticated
  USING (
    public.can_manage_fees(school_id)
    OR (school_id = public.my_school_id() AND student_id IN (SELECT public.my_student_ids()))
  );
DROP POLICY IF EXISTS "receipts_write" ON public.receipts;
CREATE POLICY "receipts_write" ON public.receipts FOR ALL TO authenticated
  USING (public.can_manage_fees(school_id))
  WITH CHECK (public.can_manage_fees(school_id));

DROP POLICY IF EXISTS "uneb_remittances_school_all" ON public.uneb_remittances;
DROP POLICY IF EXISTS "uneb_remittances_manage" ON public.uneb_remittances;
CREATE POLICY "uneb_remittances_manage" ON public.uneb_remittances FOR ALL TO authenticated
  USING (public.can_manage_fees(school_id))
  WITH CHECK (public.can_manage_fees(school_id));

-- Performance reviews: school leadership writes them; staff see their own.
DROP POLICY IF EXISTS "staff_reviews_school" ON public.staff_reviews;
DROP POLICY IF EXISTS "staff_reviews_manage" ON public.staff_reviews;
CREATE POLICY "staff_reviews_manage" ON public.staff_reviews FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']));
DROP POLICY IF EXISTS "staff_reviews_own" ON public.staff_reviews;
CREATE POLICY "staff_reviews_own" ON public.staff_reviews FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());

-- Leave: anyone on staff asks for their own; school leadership decides.
DROP POLICY IF EXISTS "School users leave_requests all" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_school" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_manage" ON public.leave_requests;
CREATE POLICY "leave_requests_manage" ON public.leave_requests FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']));
DROP POLICY IF EXISTS "leave_requests_own_read" ON public.leave_requests;
CREATE POLICY "leave_requests_own_read" ON public.leave_requests FOR SELECT TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id());
DROP POLICY IF EXISTS "leave_requests_own_apply" ON public.leave_requests;
CREATE POLICY "leave_requests_own_apply" ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (school_id = public.my_school_id() AND staff_id = public.my_user_id() AND status = 'pending');
DROP POLICY IF EXISTS "leave_requests_own_withdraw" ON public.leave_requests;
CREATE POLICY "leave_requests_own_withdraw" ON public.leave_requests FOR DELETE TO authenticated
  USING (school_id = public.my_school_id() AND staff_id = public.my_user_id() AND status = 'pending');

DROP POLICY IF EXISTS "leave_approvals_insert" ON public.leave_approvals;
DROP POLICY IF EXISTS "leave_approvals_school" ON public.leave_approvals;
DROP POLICY IF EXISTS "leave_approvals_select" ON public.leave_approvals;
DROP POLICY IF EXISTS "leave_approvals_manage" ON public.leave_approvals;
CREATE POLICY "leave_approvals_manage" ON public.leave_approvals FOR ALL TO authenticated
  USING (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']))
  WITH CHECK (public.holds_school_role(school_id, ARRAY['school_admin','admin','headmaster','dean_of_studies']));
DROP POLICY IF EXISTS "leave_approvals_own" ON public.leave_approvals;
CREATE POLICY "leave_approvals_own" ON public.leave_approvals FOR SELECT TO authenticated
  USING (
    school_id = public.my_school_id()
    AND EXISTS (
      SELECT 1 FROM public.leave_requests r
      WHERE r.id = leave_request_id AND r.staff_id = public.my_user_id()
    )
  );

-- The old rule read `name` from exams (the exam's title) instead of the file
-- path, so no pupil could open an assigned paper.
DROP POLICY IF EXISTS "Students view assigned source papers" ON storage.objects;
CREATE POLICY "Students view assigned source papers" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'exam-papers'
    AND EXISTS (
      SELECT 1 FROM public.exams e
      WHERE e.id::text = (storage.foldername(storage.objects.name))[2]
        AND e.school_id = public.my_school_id()
        AND e.class_id IN (SELECT class_id FROM public.students WHERE id IN (SELECT public.my_student_ids()))
        AND EXISTS (SELECT 1 FROM public.users u WHERE u.auth_id = auth.uid() AND u.role = 'student')
        AND e.paper_model #>> '{assignment,published}' = 'true'
    )
  );
