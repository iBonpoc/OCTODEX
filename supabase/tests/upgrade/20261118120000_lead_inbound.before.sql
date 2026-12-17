-- Before #4530: a lead with an old outgoing call and no incoming time (nothing ever wrote last_inbound_at).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000004530', 'Upgrade Inbound Co');
insert into public.leads (id, company_id, contact_name, phone) values
  ('cacc0000-0000-4000-8000-0000000045b2', 'cacc0000-0000-4000-8000-000000004530', 'UPG4530 Ann', '5555554530');
