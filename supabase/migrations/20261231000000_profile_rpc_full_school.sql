-- The hardened login RPC returned only 14 school columns, so every session
-- lacked the signatures, motto, address, head teacher name and report options:
-- report cards printed without them. Return the school row again, keeping the
-- same caller checks.

CREATE OR REPLACE FUNCTION public.get_profile_with_school(p_auth_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user JSONB;
  v_school JSONB;
  v_school_id UUID;
  v_claim_role TEXT := COALESCE(auth.role(), '');
BEGIN
  IF v_claim_role NOT IN ('service_role', 'authenticated') THEN
    RAISE EXCEPTION 'Not authorized to read profile data' USING ERRCODE = '42501';
  END IF;

  IF v_claim_role = 'authenticated' AND auth.uid() IS DISTINCT FROM p_auth_id THEN
    RAISE EXCEPTION 'Can only read the current user profile' USING ERRCODE = '42501';
  END IF;

  IF p_auth_id IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'school', NULL);
  END IF;

  SELECT
    jsonb_build_object(
      'id', u.id,
      'auth_id', u.auth_id,
      'full_name', u.full_name,
      'role', u.role,
      'email', u.email,
      'phone', u.phone,
      'school_id', u.school_id,
      'is_active', u.is_active,
      'created_at', u.created_at,
      'password_reset_required', u.password_reset_required,
      'preferred_dashboard', u.preferred_dashboard,
      'roles', COALESCE(
        (SELECT array_agg(ur.role ORDER BY ur.created_at)::text[]
         FROM public.user_roles ur
         WHERE ur.user_id = u.id),
        ARRAY[u.role]::text[]
      )
    ) INTO v_user
    FROM public.users u
   WHERE u.auth_id = p_auth_id
   LIMIT 1;

  IF v_user IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'school', NULL);
  END IF;

  v_school_id := (v_user ->> 'school_id')::UUID;

  IF v_school_id IS NOT NULL THEN
    -- Billing identifiers and internal notes stay on the server.
    SELECT to_jsonb(s) - ARRAY[
      'stripe_customer_id', 'stripe_subscription_id', 'paypal_subscription_id',
      'notes', 'onboarding_notes', 'onboarded_by'
    ] INTO v_school
      FROM public.schools s
     WHERE s.id = v_school_id
     LIMIT 1;
  END IF;

  RETURN jsonb_build_object('user', v_user, 'school', v_school);
END;
$$;

REVOKE ALL ON FUNCTION public.get_profile_with_school(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profile_with_school(UUID) TO service_role, authenticated;
