-- #5588 on a database that already has a service's leads and a webhook whose key was changed (rule 15)
insert into public.companies (id, name) values ('c8360000-0000-4000-8000-000000000001', 'T836 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values
  ('c8360000-0000-4000-8000-0000000000a1', 'c8360000-0000-4000-8000-000000000001', 'Thumbtack (test)', 'marketplace');
insert into public.intake_endpoints (id, company_id, kind, token_hash, token_hint, source_id, prev_token_hash, prev_rotated_at, rotated_at) values
  ('c8360000-0000-4000-8000-0000000000e1', 'c8360000-0000-4000-8000-000000000001', 'webhook', repeat('8', 64), '8888', 'c8360000-0000-4000-8000-0000000000a1', repeat('7', 64), now(), now());
-- two leads of a service (with a price, without one), a deleted one of the same number, a lead of the company's own
insert into public.leads (id, company_id, source_id, contact_name, phone, provider, provider_ref, deleted_at) values
  ('c8360000-0000-4000-8000-0000000000b1', 'c8360000-0000-4000-8000-000000000001', 'c8360000-0000-4000-8000-0000000000a1', 'Priced', '+13235558361', 'thumbtack', 'up-1', null),
  ('c8360000-0000-4000-8000-0000000000b2', 'c8360000-0000-4000-8000-000000000001', 'c8360000-0000-4000-8000-0000000000a1', 'No price', '+13235558362', 'thumbtack', 'up-2', null),
  ('c8360000-0000-4000-8000-0000000000b3', 'c8360000-0000-4000-8000-000000000001', 'c8360000-0000-4000-8000-0000000000a1', 'Deleted', '+13235558363', 'thumbtack', 'up-1', now()),
  ('c8360000-0000-4000-8000-0000000000b4', 'c8360000-0000-4000-8000-000000000001', 'c8360000-0000-4000-8000-0000000000a1', 'Own', '+13235558364', null, null, null);
insert into public.lead_costs (lead_id, company_id, cost_cents, origin) values
  ('c8360000-0000-4000-8000-0000000000b1', 'c8360000-0000-4000-8000-000000000001', 4550, 'provider');
