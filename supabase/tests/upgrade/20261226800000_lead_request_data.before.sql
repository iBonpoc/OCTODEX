-- #5633 on a database that already has a service's lead with its phone, a file and a lead without a street (rule 15)
insert into public.companies (id, name) values ('c8380000-0000-4000-8000-000000000001', 'T838 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values ('c8380000-0000-4000-8000-0000000000a1', 'c8380000-0000-4000-8000-000000000001', 'Thumbtack (test)', 'marketplace');
insert into public.intake_endpoints (id, company_id, kind, token_hash, token_hint, source_id) values
  ('c8380000-0000-4000-8000-0000000000e1', 'c8380000-0000-4000-8000-000000000001', 'webhook', repeat('8', 63) || '3', '8383', 'c8380000-0000-4000-8000-0000000000a1');
select public.intake_submit('webhook', repeat('8', 63) || '3', 'e:tt:up-838', repeat('a', 64), null, '{"name":"Was Here","phone":"+13235558381","provider":"thumbtack","provider_ref":"up-838","city":"Glendale","zip":"91205"}', '{}');
insert into public.files (id, company_id, kind, upload_status) values ('c8380000-0000-4000-8000-0000000000f1', 'c8380000-0000-4000-8000-000000000001', 'photo', 'local');
