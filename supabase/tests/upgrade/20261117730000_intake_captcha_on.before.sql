-- #3360 on a database that already has ways in: an old form and an old webhook, both without a captcha
insert into public.companies (id, name) values ('c4770000-0000-4000-8000-0000000000c1', 'T477 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values
  ('c4770000-0000-4000-8000-0000000000c2', 'c4770000-0000-4000-8000-0000000000c1', 'Website (T477 upgrade)', 'own');
insert into public.intake_endpoints (id, company_id, kind, token_hash, public_token, token_hint, source_id) values
  ('c4770000-0000-4000-8000-0000000000c3', 'c4770000-0000-4000-8000-0000000000c1', 'form', repeat('5', 64), 'f' || repeat('5', 32), '5555', 'c4770000-0000-4000-8000-0000000000c2'),
  ('c4770000-0000-4000-8000-0000000000c4', 'c4770000-0000-4000-8000-0000000000c1', 'webhook', repeat('6', 64), null, '6666', 'c4770000-0000-4000-8000-0000000000c2');
