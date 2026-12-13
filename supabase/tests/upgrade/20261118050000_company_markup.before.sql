-- Before #2437 А: a company with a material priced from its cost at an own 10 % markup and one with no markup (null).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000002437', 'Upgrade Markup Co');
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents) values
  ('cacc0000-0000-4000-8000-0000000024d1', 'cacc0000-0000-4000-8000-000000002437', 'material', 'UPG2437 coil', 'ft', 0),
  ('cacc0000-0000-4000-8000-0000000024d2', 'cacc0000-0000-4000-8000-000000002437', 'material', 'UPG2437 bare', 'ft', 0);
insert into public.catalog_item_costs (item_id, company_id, unit_cost_cents, vendor_tax_bps, markup_bps) values
  ('cacc0000-0000-4000-8000-0000000024d1', 'cacc0000-0000-4000-8000-000000002437', 1000, 0, 1000),
  ('cacc0000-0000-4000-8000-0000000024d2', 'cacc0000-0000-4000-8000-000000002437', 1000, 0, null);
