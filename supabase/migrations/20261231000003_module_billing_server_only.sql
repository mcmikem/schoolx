-- Add-on records are written by the server only. A school admin could insert or
-- edit their own school's entitlement with their session key, which switches a
-- paid pack on without paying. Every writer in the app uses the service key.
-- Schools keep read access. Safe to run more than once.
drop policy if exists school_module_entitlements_write on public.school_module_entitlements;
drop policy if exists "School admins manage entitlements" on public.school_module_entitlements;
drop policy if exists school_module_purchases_write on public.school_module_purchases;
drop policy if exists "School admins manage purchases" on public.school_module_purchases;

-- The read policies allowed any school's admin (is_school_admin() with no school)
-- to see every school's add-ons and payment references. Own school only.
drop policy if exists school_module_entitlements_select on public.school_module_entitlements;
drop policy if exists "School users read own entitlements" on public.school_module_entitlements;
create policy school_module_entitlements_select on public.school_module_entitlements
  for select to authenticated
  using (school_id = public.my_school_id() or public.is_super_admin());
drop policy if exists school_module_purchases_select on public.school_module_purchases;
drop policy if exists "School users read own purchases" on public.school_module_purchases;
create policy school_module_purchases_select on public.school_module_purchases
  for select to authenticated
  using (school_id = public.my_school_id() or public.is_super_admin());
