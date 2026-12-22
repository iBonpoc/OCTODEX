-- Before: a client marked «do not service» — the old trigger copied the reason into the journal line.
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000022110000', 'Upgrade Dns Trace Co');
insert into public.customers (id, company_id, display_name, status, do_not_service_reason) values
  ('cacc0000-0000-4000-8000-0000221100c1', 'cacc0000-0000-4000-8000-000022110000', 'UPGDNS Old', 'do_not_service', 'old reason');
