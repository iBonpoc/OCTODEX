-- Before #4665: a company that works today, with a client its people keep editing.
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004665', 'Upgrade Company Plans Co');
insert into public.customers (id, company_id, display_name) values
  ('cacc0000-0000-4000-8000-0000000046c1', 'cacc0000-0000-4000-8000-000000004665', 'UPG4665 Client');
