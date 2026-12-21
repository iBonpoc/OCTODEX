-- After #4994: the budget moved into lead_budgets, the column is empty, the lead itself is untouched (no updated_at /
-- row_version bump — phones do not download it again); the lead without a budget has no satellite row. Clean up
-- (the satellite first: its FK to the lead).
do $$ begin
  if (select budget_cents from public.lead_budgets where lead_id = '5acc0000-0000-4000-8000-000000004994') is distinct from 120000 then
    raise exception 'upgrade: the budget of a lead moves into lead_budgets';
  end if;
  if exists (select 1 from public.leads where company_id = 'cacc0000-0000-4000-8000-000000004994' and budget_cents is not null) then
    raise exception 'upgrade: leads.budget_cents is empty after the move';
  end if;
  if (select (updated_at, row_version) is distinct from ('2026-12-01 10:00:00+00'::timestamptz, 3::bigint) from public.leads where id = '5acc0000-0000-4000-8000-000000004994') then
    raise exception 'upgrade: the lead is not touched by the move (updated_at, row_version)';
  end if;
  if exists (select 1 from public.lead_budgets where lead_id = '5acc0000-0000-4000-8000-000000004995') then
    raise exception 'upgrade: a lead without a budget gets no satellite row';
  end if;
end $$;
delete from public.lead_budgets where company_id = 'cacc0000-0000-4000-8000-000000004994';
set session_replication_role = replica;
delete from public.leads where company_id = 'cacc0000-0000-4000-8000-000000004994';
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000004994';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004994';
set session_replication_role = default;
\echo 'upgrade 20261220220000_lead_budgets ok'
