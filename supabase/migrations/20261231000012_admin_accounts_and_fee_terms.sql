-- 1. Administrator accounts may only be changed by someone of that standing.
--    Server routes use the service role (no auth.uid()) and check for
--    themselves; this covers writes made with a person's own login.
CREATE OR REPLACE FUNCTION public.may_manage_admin_role(p_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_role IS NULL
    OR p_role NOT IN ('school_admin', 'admin', 'super_admin')
    OR public.is_super_admin()
    OR (
      p_role = 'school_admin'
      AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.auth_id = auth.uid()
          AND (
            u.role IN ('school_admin', 'admin')
            OR EXISTS (
              SELECT 1 FROM public.user_roles ur
              WHERE ur.user_id = u.id AND ur.role::text IN ('school_admin', 'admin')
            )
          )
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.guard_admin_accounts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  allowed boolean := true;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    allowed := public.may_manage_admin_role(NEW.role);
  ELSIF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    allowed := public.may_manage_admin_role(OLD.role) AND public.may_manage_admin_role(NEW.role);
  END IF;

  -- Removing or switching off an account takes every hat it wears with it.
  IF allowed
     AND (TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND NEW.is_active IS DISTINCT FROM OLD.is_active))
     AND OLD.auth_id IS DISTINCT FROM auth.uid() THEN
    allowed := public.may_manage_admin_role(OLD.role) AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = OLD.id AND NOT public.may_manage_admin_role(ur.role::text)
    );
  END IF;

  IF NOT allowed THEN
    RAISE EXCEPTION 'Only an administrator can change an administrator account' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_admin_hats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Re-saving a hat already held (the primary-role sync does this) is fine.
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = NEW.user_id AND role = NEW.role) THEN
      RETURN NEW;
    END IF;
    IF NOT public.may_manage_admin_role(NEW.role::text) THEN
      RAISE EXCEPTION 'Only an administrator can grant that role' USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.user_id IS DISTINCT FROM OLD.user_id)
       AND NOT (public.may_manage_admin_role(OLD.role::text) AND public.may_manage_admin_role(NEW.role::text)) THEN
      RAISE EXCEPTION 'Only an administrator can change that role' USING ERRCODE = '42501';
    END IF;
  ELSE
    -- A hat going because the account itself is going was checked there.
    IF EXISTS (SELECT 1 FROM public.users WHERE id = OLD.user_id)
       AND NOT public.may_manage_admin_role(OLD.role::text) THEN
      RAISE EXCEPTION 'Only an administrator can remove that role' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Named to run after users_guard_self_update_trg, which resets own-row edits.
DROP TRIGGER IF EXISTS users_guard_z_admin_accounts ON public.users;
CREATE TRIGGER users_guard_z_admin_accounts
  BEFORE INSERT OR UPDATE OR DELETE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_admin_accounts();

DROP TRIGGER IF EXISTS user_roles_guard_admin_hats ON public.user_roles;
CREATE TRIGGER user_roles_guard_admin_hats
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_admin_hats();

-- 2. These policies matched any row whose school the caller could see, which
--    includes the demo school for visitors who are not signed in.
DROP POLICY IF EXISTS "Schools manage own SMS templates" ON public.sms_templates;
DROP POLICY IF EXISTS "Schools manage own SMS automations" ON public.sms_automations;
DROP POLICY IF EXISTS "Schools view own SMS logs" ON public.sms_logs;

DROP POLICY IF EXISTS "Schools manage their report templates" ON public.report_templates;
DROP POLICY IF EXISTS "report_templates_school" ON public.report_templates;
CREATE POLICY "report_templates_school" ON public.report_templates FOR ALL TO authenticated
  USING (school_id = public.my_school_id() OR public.is_super_admin())
  WITH CHECK (school_id = public.my_school_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "Schools manage their student conduct" ON public.student_conduct;
DROP POLICY IF EXISTS "student_conduct_school" ON public.student_conduct;
CREATE POLICY "student_conduct_school" ON public.student_conduct FOR ALL TO authenticated
  USING (school_id = public.my_school_id() OR public.is_super_admin())
  WITH CHECK (school_id = public.my_school_id() OR public.is_super_admin());

-- 3. Fee terms had no rule for saving at all.
DROP POLICY IF EXISTS "fee_terms_manage" ON public.fee_terms;
CREATE POLICY "fee_terms_manage" ON public.fee_terms FOR ALL TO authenticated
  USING (public.can_manage_fees(school_id))
  WITH CHECK (public.can_manage_fees(school_id));

DROP POLICY IF EXISTS "fee_term_lines_delete" ON public.fee_term_lines;
DROP POLICY IF EXISTS "fee_term_lines_manage" ON public.fee_term_lines;
CREATE POLICY "fee_term_lines_manage" ON public.fee_term_lines FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.fee_terms ft WHERE ft.id = term_id AND public.can_manage_fees(ft.school_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.fee_terms ft WHERE ft.id = term_id AND public.can_manage_fees(ft.school_id)));

-- 4. The logo bucket could be listed by anyone, which gave away the signature
--    files. Pictures still load by their own link.
DROP POLICY IF EXISTS "Allow public to view school logos" ON storage.objects;
DROP POLICY IF EXISTS "School admins list their logo files" ON storage.objects;
CREATE POLICY "School admins list their logo files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'school-logos' AND public.can_write_school_logo(name));
