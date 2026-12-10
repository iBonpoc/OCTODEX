-- #3866 on a database that already has letters: an automatic signed copy (estimate, no requester) and a manual repeat
insert into public.companies (id, name) values ('c8660000-0000-4000-8000-0000000000c1', 'T3866 upgrade co');
insert into public.customers (id, company_id, display_name) values ('c8660000-0000-4000-8000-0000000000c2', 'c8660000-0000-4000-8000-0000000000c1', 'T3866 Client');
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('c8660000-0000-4000-8000-0000000000c5', 'c8660000-0000-4000-8000-0000000000c1', 'c8660000-0000-4000-8000-0000000000c2', '3866 Main St', 'Pasadena');
insert into public.estimates (id, company_id, customer_id, property_id, title) values
  ('c8660000-0000-4000-8000-0000000000c3', 'c8660000-0000-4000-8000-0000000000c1', 'c8660000-0000-4000-8000-0000000000c2', 'c8660000-0000-4000-8000-0000000000c5', 'T3866 estimate');
insert into public.email_outbox (id, company_id, estimate_id, kind, lang, status) values
  ('c8660000-0000-4000-8000-0000000000c4', 'c8660000-0000-4000-8000-0000000000c1', 'c8660000-0000-4000-8000-0000000000c3', 'signed_copy', 'en', 'skipped_off');
