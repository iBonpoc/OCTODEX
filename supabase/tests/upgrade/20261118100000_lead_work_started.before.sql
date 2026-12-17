-- Before #4529: a new lead that already has an estimate (made before the server moved such leads).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004529', 'Upgrade Work Started Co');
insert into public.customers (id, company_id, display_name) values
  ('cacc0000-0000-4000-8000-0000000045c1', 'cacc0000-0000-4000-8000-000000004529', 'UPG4529 Client');
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('cacc0000-0000-4000-8000-0000000045d1', 'cacc0000-0000-4000-8000-000000004529', 'cacc0000-0000-4000-8000-0000000045c1', '1 Upgrade St', 'Pasadena');
insert into public.leads (id, company_id, contact_name, phone) values
  ('cacc0000-0000-4000-8000-0000000045b1', 'cacc0000-0000-4000-8000-000000004529', 'UPG4529 Ann', '5555554529');
insert into public.estimates (id, company_id, customer_id, property_id, lead_id) values
  ('cacc0000-0000-4000-8000-0000000045e1', 'cacc0000-0000-4000-8000-000000004529', 'cacc0000-0000-4000-8000-0000000045c1',
   'cacc0000-0000-4000-8000-0000000045d1', 'cacc0000-0000-4000-8000-0000000045b1');
