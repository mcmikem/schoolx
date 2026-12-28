-- Any signed-in user of a school could write its subscription ledger, including
-- the amount and what a payment activates. Only the server writes it now.
DROP POLICY IF EXISTS "School users subscription payments all" ON public.subscription_payments;
DROP POLICY IF EXISTS "School users read subscription payments" ON public.subscription_payments;
CREATE POLICY "School users read subscription payments"
  ON public.subscription_payments FOR SELECT TO authenticated
  USING (school_id = public.my_school_id());

DROP POLICY IF EXISTS "School users pending mobile payments all" ON public.pending_mobile_payments;
