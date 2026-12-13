-- Before #4353: two companies with a number of their own — 18 % and the default 15 % — and an item «as the company» at 18 %.
insert into public.companies (id, name) values
  ('cacc0000-0000-4000-8000-000000004353', 'Upgrade Echo Co'),
  ('cacc0000-0000-4000-8000-000000004354', 'Upgrade Echo Default Co');
insert into public.company_cost_settings (company_id, material_markup_bps) values
  ('cacc0000-0000-4000-8000-000000004353', 1800),
  ('cacc0000-0000-4000-8000-000000004354', 1500);
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents) values
  ('cacc0000-0000-4000-8000-0000000043d1', 'cacc0000-0000-4000-8000-000000004353', 'material', 'UPG4353 coil', 'ft', 0);
insert into public.catalog_item_costs (item_id, company_id, unit_cost_cents, vendor_tax_bps, markup_bps, markup_from_company) values
  ('cacc0000-0000-4000-8000-0000000043d1', 'cacc0000-0000-4000-8000-000000004353', 1000, 0, 1800, true);
