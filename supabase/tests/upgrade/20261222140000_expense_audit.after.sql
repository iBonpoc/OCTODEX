-- After #2009: the old expense is as it was; its next change is in the journal. Clean up.
do $$ begin
  if (select (amount_cents, row_version) is distinct from (1200::bigint, 2::bigint) from public.expenses where id = 'eacc0000-0000-4000-8000-000000002009')
     or exists (select 1 from public.audit_log where entity_id = 'eacc0000-0000-4000-8000-000000002009') then
    raise exception 'UPG2009: the migration touched an old expense';
  end if;
  update public.expenses set amount_cents = 1300 where id = 'eacc0000-0000-4000-8000-000000002009';
  if (select count(*) from public.audit_log where entity_type = 'expenses' and entity_id = 'eacc0000-0000-4000-8000-000000002009'
         and before ->> 'amount_cents' = '1200' and after ->> 'amount_cents' = '1300' and actor_type = 'system') <> 1 then
    raise exception 'UPG2009: a change of an old expense is not in the journal';
  end if;
end $$;
set session_replication_role = replica;  -- audit_log is append-only (its trigger)
delete from public.audit_log where company_id = 'cacc0000-0000-4000-8000-000000002009';
delete from public.expenses where company_id = 'cacc0000-0000-4000-8000-000000002009';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000002009';
set session_replication_role = default;
\echo 'UPG2009 an old expense is untouched, its next change is journaled'
