-- After #5522 path Б: the unchecked one says nothing of a drawing, its line and sum are as they were; the plain one is not touched. Clean up as 20261226440000.
do $$ begin
  if (select (doc, amount_cents, status) is distinct from ('{"lines": [{"id": "p1", "name": "Part (test)", "quantity": "1", "unitPriceCents": 100, "made": {"role": "part", "module": "gutters"}}]}'::jsonb, 100::bigint, 'sent'::text) from public.change_orders where id = '5acc0000-0000-4000-8000-000000055204') then
    raise exception 'upgrade: what an old change order says of a drawing is taken out, the rest stays';
  end if;
  if (select row_version <> 1 or doc <> '{"lines": [{"id": "p1", "name": "Part (test)", "quantity": "1", "unitPriceCents": 100, "made": {"role": "part", "module": "gutters"}}]}'::jsonb from public.change_orders where id = '5acc0000-0000-4000-8000-000000055205') then
    raise exception 'upgrade: a plain change order is not touched';
  end if;
end $$;
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.change_orders where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from public.status_events where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from public.jobs where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from public.properties where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005522';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005522';
set session_replication_role = default;
\echo 'upgrade 20261226560000_gutter_agreed_changes ok'
