-- The Documents add-on (letters and Exam Lab printing). Without this row no
-- school can be given the entitlement: module_key references module_catalog.
insert into public.module_catalog (
  module_key, display_name, description,
  annual_price_small, annual_price_medium, annual_price_large,
  is_active, sort_order
)
values
  ('documents', 'Documents', 'Letters, circulars and printed Exam Lab papers.', 150000, 300000, 525000, true, 22)
on conflict (module_key) do nothing;
