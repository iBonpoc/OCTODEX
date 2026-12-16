-- Before #4503: a client with its person and address, added by the office (as every client was until now).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004503', 'Upgrade Tech Adds Co');
insert into public.customers (id, company_id, display_name) values
  ('cacc0000-0000-4000-8000-0000000045c1', 'cacc0000-0000-4000-8000-000000004503', 'UPG4503 Ann');
insert into public.contacts (id, company_id, customer_id, name, phone, is_primary) values
  ('cacc0000-0000-4000-8000-0000000045b1', 'cacc0000-0000-4000-8000-000000004503', 'cacc0000-0000-4000-8000-0000000045c1', 'UPG4503 Ann', '5555550450', true);
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('cacc0000-0000-4000-8000-0000000045d1', 'cacc0000-0000-4000-8000-000000004503', 'cacc0000-0000-4000-8000-0000000045c1', '1 Upgrade St', 'Pasadena');
