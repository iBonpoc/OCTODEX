-- #4368 (К1, founder 13.12.2026: «поле «Источник» не должно быть предзаполнено — я не сразу знаю, откуда он пришёл»):
-- a lead may be saved without a source.
--
-- * public.leads.source_id: NOT NULL dropped. The foreign key (company_id, source_id) → lead_sources stays: a source that is
--   given is still the company's own. customers.lead_source_id was already nullable (a client without a source).
-- * Nothing else reads the column as required: the intake endpoints keep giving their own source; the lead-member rights
--   trigger (20261117370000) compares it with «is distinct from»; the app's report shows an empty source as «Не указан».
-- * Older builds always send a source — their rows are as before. Rows already there keep theirs (nothing is cleared).
-- rule16: a constraint is relaxed (widening, one step) — nothing renamed or dropped; no new function or table, no grant.
-- Tests: supabase/tests/core_rls.sql T680–T683; upgrade/20261118070000_lead_source_optional.{before,after}.sql.

alter table public.leads alter column source_id drop not null;
