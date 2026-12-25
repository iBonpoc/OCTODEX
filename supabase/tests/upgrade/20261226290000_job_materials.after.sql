-- After #5318: the line made before is as it was, its variant and pack unknown (never guessed). Clean up as 20261220170000.
do $$ begin
  if (select (name, qty, unit, variant_attr, variant_value, pack_size) is distinct from ('Old line (test)', 2::numeric, 'box', null::text, null::text, null::numeric)
        from public.purchase_order_lines where id = '5acc0000-0000-4000-8000-000000005319') then
    raise exception 'upgrade: a line made before the migration stays as it was, its variant and pack not known';
  end if;
end $$;
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005318';
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.status_events where entity_id = '5acc0000-0000-4000-8000-000000005318';
delete from public.purchase_order_lines where id = '5acc0000-0000-4000-8000-000000005319';
delete from public.purchase_orders where id = '5acc0000-0000-4000-8000-000000005318';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005318';
set session_replication_role = default;
\echo 'upgrade 20261226290000_job_materials ok'
