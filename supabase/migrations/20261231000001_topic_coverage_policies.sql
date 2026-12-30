-- "SELECT id FROM my_class_ids()" bound "id" to topic_coverage.id, because the
-- function's column is not called id. No row ever matched, so nobody could save
-- or read topic progress. Select the function's value instead.

DROP POLICY IF EXISTS "topic_coverage_select" ON public.topic_coverage;
DROP POLICY IF EXISTS "topic_coverage_insert" ON public.topic_coverage;
DROP POLICY IF EXISTS "topic_coverage_update" ON public.topic_coverage;
DROP POLICY IF EXISTS "topic_coverage_delete" ON public.topic_coverage;

CREATE POLICY "topic_coverage_select" ON public.topic_coverage
  FOR SELECT TO authenticated
  USING (class_id IN (SELECT my_class_ids()));
CREATE POLICY "topic_coverage_insert" ON public.topic_coverage
  FOR INSERT TO authenticated
  WITH CHECK (class_id IN (SELECT my_class_ids()) AND is_staff_role());
CREATE POLICY "topic_coverage_update" ON public.topic_coverage
  FOR UPDATE TO authenticated
  USING (class_id IN (SELECT my_class_ids()) AND is_staff_role());
CREATE POLICY "topic_coverage_delete" ON public.topic_coverage
  FOR DELETE TO authenticated
  USING (class_id IN (SELECT my_class_ids()) AND is_school_admin(my_school_id()));
