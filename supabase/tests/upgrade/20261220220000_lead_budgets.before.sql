-- Before #4994: a lead with a budget in leads.budget_cents and one without.
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004994', 'Upgrade Lead Budget Co');
insert into public.leads (id, company_id, contact_name, phone, budget_cents) values
  ('5acc0000-0000-4000-8000-000000004994', 'cacc0000-0000-4000-8000-000000004994', 'Budget Lead', '+13235550001', 120000),
  ('5acc0000-0000-4000-8000-000000004995', 'cacc0000-0000-4000-8000-000000004994', 'No Budget Lead', '+13235550002', null);
-- a known «last changed» (past its own triggers), to see the move does not bump it
set session_replication_role = replica;
update public.leads set updated_at = '2026-12-01 10:00:00+00', row_version = 3 where id = '5acc0000-0000-4000-8000-000000004994';
set session_replication_role = default;
