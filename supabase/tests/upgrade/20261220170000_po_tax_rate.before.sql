-- Before #4985: a company with a sent purchase order (no tax rate yet).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004985', 'Upgrade PO Tax Co');
insert into public.purchase_orders (id, company_id, status) values
  ('5acc0000-0000-4000-8000-000000004985', 'cacc0000-0000-4000-8000-000000004985', 'sent');
