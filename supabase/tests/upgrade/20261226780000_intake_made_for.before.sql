-- #5582 on a database that already has ways in (rule 15): a Zapier key with the source «Thumbtack» and the consent on, a form
insert into public.companies (id, name) values ('c8370000-0000-4000-8000-000000000001', 'T837 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values
  ('c8370000-0000-4000-8000-0000000000a1', 'c8370000-0000-4000-8000-000000000001', 'Thumbtack (test)', 'marketplace');
insert into public.intake_endpoints (id, company_id, kind, token_hash, public_token, token_hint, source_id, sms_consent_enabled) values
  ('c8370000-0000-4000-8000-0000000000e1', 'c8370000-0000-4000-8000-000000000001', 'webhook', repeat('5', 64), null, '5555', 'c8370000-0000-4000-8000-0000000000a1', true),
  ('c8370000-0000-4000-8000-0000000000e2', 'c8370000-0000-4000-8000-000000000001', 'form', repeat('6', 64), 'f' || repeat('6', 32), '6666', 'c8370000-0000-4000-8000-0000000000a1', true);
create table tst_837_was as select to_jsonb(e) as j from public.intake_endpoints e;
