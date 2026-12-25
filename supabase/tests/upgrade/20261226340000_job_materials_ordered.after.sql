-- After #5318 PR 90-3: the decision made before is as it was, and not answered about. Clean up as 20261226290000.
do $$ begin
  if (select (own_qty, need_seen, skipped, ordered_qty, ordered_line_ids) is distinct from (7::numeric, 10::numeric, false, null::numeric, null::uuid[])
        from public.job_materials where id = '5acc0000-0000-4000-8000-000000005405') then
    raise exception 'upgrade: a decision made before the migration stays as it was, not answered about';
  end if;
end $$;
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.job_materials where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.status_events where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.jobs where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.catalog_items where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.properties where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005400';
set session_replication_role = default;
\echo 'upgrade 20261226340000_job_materials_ordered ok'
