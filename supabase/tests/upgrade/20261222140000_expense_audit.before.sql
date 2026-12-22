-- Before #2009: an expense made and corrected earlier — with no row in the journal.
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000002009', 'Upgrade Expense Co');
insert into public.expenses (id, company_id, vendor, amount_cents, category) values
  ('eacc0000-0000-4000-8000-000000002009', 'cacc0000-0000-4000-8000-000000002009', 'UPG2009', 12000, 'materials');
update public.expenses set amount_cents = 1200 where id = 'eacc0000-0000-4000-8000-000000002009';
