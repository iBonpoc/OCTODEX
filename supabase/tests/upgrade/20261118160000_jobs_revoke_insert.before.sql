-- Before #611: a company with a job the old app inserted itself (a row is a row — the migration only takes the right away).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000000611', 'Upgrade Jobs Insert Co');
insert into public.customers (id, company_id, display_name) values
  ('cacc0000-0000-4000-8000-0000000006c1', 'cacc0000-0000-4000-8000-000000000611', 'UPG611 Client');
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('cacc0000-0000-4000-8000-0000000006d1', 'cacc0000-0000-4000-8000-000000000611', 'cacc0000-0000-4000-8000-0000000006c1', '611 Old St', 'Pasadena');
insert into public.jobs (id, company_id, title, customer_id, property_id) values
  ('cacc0000-0000-4000-8000-0000000006e1', 'cacc0000-0000-4000-8000-000000000611', 'UPG611 old job', 'cacc0000-0000-4000-8000-0000000006c1', 'cacc0000-0000-4000-8000-0000000006d1');
