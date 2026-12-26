-- After #5318 PR 90-3: the decision made before is as it was, and not answered about. Clean up as 20261226290000.
do $$ begin
  if (select (own_qty, need_seen, skipped, ordered_qty, ordered_basis, need_order, need_measured, need_by) is distinct from (7::numeric, 10::numeric, false, null::numeric, null::text, null::numeric, null::numeric, null::text)
        from public.job_materials where id = '5acc0000-0000-4000-8000-000000005405') then
    raise exception 'upgrade: a decision made before the migration stays as it was, not answered about';
  end if;
  if (select (own_qty, skipped, skip_qty, deleted_at is not null) is distinct from (0::numeric, false, null::numeric, true) from public.job_materials where id = '5acc0000-0000-4000-8000-000000005409') then
    raise exception 'upgrade: a decision taken back before the migration holds nothing any more';
  end if;
  if (select (qty, pack_size, item_unit) is distinct from (2::numeric, 50::numeric, null::text) from public.purchase_order_lines where id = '5acc0000-0000-4000-8000-000000005407') then
    raise exception 'upgrade: an order''s line made before the migration stays as it was, its item''s unit not known';
  end if;
end $$;
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.purchase_order_lines where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.purchase_orders where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.job_materials where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.status_events where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.jobs where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.catalog_items where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.properties where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005400';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005400';
set session_replication_role = default;
\echo 'upgrade 20261226440000_job_materials_ordered ok'
