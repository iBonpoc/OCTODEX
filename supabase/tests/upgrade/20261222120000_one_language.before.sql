-- Before #5062: a client without a language whose lead is Spanish (linked already) with a sent estimate, and a client with one.
insert into public.companies (id, name, doc_language) values ('ca506200-0000-4000-8000-000000000001', 'Upgrade Language Co', 'en');
insert into public.lead_sources (id, company_id, name, kind) values ('1a506200-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', 'Upgrade source', 'own');
insert into public.customers (id, company_id, display_name) values
  ('c5062000-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', 'Upgrade No Language'),
  ('c5062000-0000-4000-8000-000000000002', 'ca506200-0000-4000-8000-000000000001', 'Upgrade Russian');
insert into public.contacts (id, company_id, customer_id, name, is_primary, preferred_language) values
  ('b5062000-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', 'c5062000-0000-4000-8000-000000000001', 'Upgrade No Language', true, null),
  ('b5062000-0000-4000-8000-000000000002', 'ca506200-0000-4000-8000-000000000001', 'c5062000-0000-4000-8000-000000000002', 'Upgrade Russian', true, 'ru');
update public.customers set primary_contact_id = ('b' || substr(id::text, 2))::uuid where company_id = 'ca506200-0000-4000-8000-000000000001';
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('d5062000-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', 'c5062000-0000-4000-8000-000000000001', '1 Old St', 'Pasadena');
insert into public.leads (id, company_id, source_id, contact_name, language, customer_id) values
  ('15062000-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', '1a506200-0000-4000-8000-000000000001', 'Upgrade lead', 'es', 'c5062000-0000-4000-8000-000000000001');
insert into public.estimates (id, company_id, customer_id, property_id, lead_id, title) values
  ('e5062000-0000-4000-8000-000000000001', 'ca506200-0000-4000-8000-000000000001', 'c5062000-0000-4000-8000-000000000001', 'd5062000-0000-4000-8000-000000000001', '15062000-0000-4000-8000-000000000001', 'Upgrade estimate');
do $$ begin
  if app.estimate_doc_language('e5062000-0000-4000-8000-000000000001') <> 'es' then raise exception 'UPG5062 (before): the lead''s Spanish'; end if;
end $$;
