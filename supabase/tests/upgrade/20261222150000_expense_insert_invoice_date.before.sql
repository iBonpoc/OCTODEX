-- Before 20261222150000: a draft with a date and one without, a sent invoice with a date and one without.
insert into public.companies (id, name) values ('ca785000-0000-4000-8000-000000000001', 'Upgrade Invoice Date Co');
insert into public.customers (id, company_id, display_name) values ('c7850000-0000-4000-8000-0000000000c1', 'ca785000-0000-4000-8000-000000000001', 'Upgrade client');
insert into public.invoices (id, company_id, number, customer_id, kind, status, title, subtotal_cents, total_cents, sent_at) values
  ('07851000-0000-4000-8000-000000000001', 'ca785000-0000-4000-8000-000000000001', 'UPG785-1', 'c7850000-0000-4000-8000-0000000000c1', 'standalone', 'draft', 'UPG785', 100, 100, '2020-01-01'),
  ('07851000-0000-4000-8000-000000000002', 'ca785000-0000-4000-8000-000000000001', 'UPG785-2', 'c7850000-0000-4000-8000-0000000000c1', 'standalone', 'draft', 'UPG785', 100, 100, null),
  ('07851000-0000-4000-8000-000000000003', 'ca785000-0000-4000-8000-000000000001', 'UPG785-3', 'c7850000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG785', 100, 100, '2020-01-01'),
  ('07851000-0000-4000-8000-000000000004', 'ca785000-0000-4000-8000-000000000001', 'UPG785-4', 'c7850000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG785', 100, 100, null);
