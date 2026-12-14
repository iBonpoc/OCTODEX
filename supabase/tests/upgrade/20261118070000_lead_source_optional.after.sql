-- After #4368: the lead keeps its source; a lead without one is taken; the column is nullable. Clean up.
do $$
begin
  if (select source_id from public.leads where id = 'cacc0000-0000-4000-8000-0000000043b1') is distinct from 'cacc0000-0000-4000-8000-0000000043a1'::uuid then
    raise exception 'UPG4368: the existing lead lost its source';
  end if;
  if (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name = 'source_id') <> 'YES' then
    raise exception 'UPG4368: leads.source_id is still NOT NULL';
  end if;
end $$;
-- clean up past the triggers (a lead makes its contact; the children go by their foreign keys)
do $$
begin
  set local session_replication_role = replica;
  delete from public.contacts where company_id = 'cacc0000-0000-4000-8000-000000004368';
  delete from public.leads where company_id = 'cacc0000-0000-4000-8000-000000004368';
  delete from public.lead_sources where company_id = 'cacc0000-0000-4000-8000-000000004368';
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004368';
  set local session_replication_role = origin;
end $$;
\echo 'UPG4368 the lead keeps its source, the column takes none'
