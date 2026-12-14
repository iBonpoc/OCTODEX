-- Before #4368: a company with a source and a lead that has it (source_id was required).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004368', 'Upgrade Source Co');
insert into public.lead_sources (id, company_id, name, kind) values
  ('cacc0000-0000-4000-8000-0000000043a1', 'cacc0000-0000-4000-8000-000000004368', 'UPG4368 Google', 'ads');
insert into public.leads (id, company_id, source_id, contact_name, phone) values
  ('cacc0000-0000-4000-8000-0000000043b1', 'cacc0000-0000-4000-8000-000000004368', 'cacc0000-0000-4000-8000-0000000043a1', 'UPG4368 Ann', '5555550100');
