-- After #4985: the order made before has the default 10.25 % and keeps its status. Clean up (children first: its status
-- event and the company's PO counter).
do $$ begin
  if (select (tax_rate_ppm, status) is distinct from (102500, 'sent') from public.purchase_orders where id = '5acc0000-0000-4000-8000-000000004985') then
    raise exception 'upgrade: an order made before the migration gets 10.25 %% and keeps its status';
  end if;
end $$;
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000004985';
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.status_events where entity_id = '5acc0000-0000-4000-8000-000000004985';
delete from public.purchase_orders where id = '5acc0000-0000-4000-8000-000000004985';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004985';
set session_replication_role = default;
\echo 'upgrade 20261220170000_po_tax_rate ok'
