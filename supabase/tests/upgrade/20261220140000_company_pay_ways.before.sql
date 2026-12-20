-- Before #4858 PR1: a company with the old payment keys and a Zelle payment recorded by an older app.
insert into public.companies (id, name, payment_settings) values
  ('cacc0000-0000-4000-8000-000000004858', 'Upgrade Pay Ways Co', '{"zelle": "pay@up4858.test", "check_payable_to": "Up 4858 LLC", "invoice_due_days": 15}');
insert into public.customers (id, company_id, display_name) values ('cdcc0000-0000-4000-8000-000000004858', 'cacc0000-0000-4000-8000-000000004858', 'Up 4858 Client');
insert into public.payments (id, company_id, customer_id, method, amount_cents, status, idempotency_key) values
  ('9acc0000-0000-4000-8000-000000004858', 'cacc0000-0000-4000-8000-000000004858', 'cdcc0000-0000-4000-8000-000000004858', 'zelle', 5000, 'succeeded', 'up-4858');
