-- #5633: the lead of a file (20261226800000) — the index on a big table, outside a transaction
create index concurrently if not exists files_company_id_lead_id_fk_idx on public.files (company_id, lead_id) where lead_id is not null;
