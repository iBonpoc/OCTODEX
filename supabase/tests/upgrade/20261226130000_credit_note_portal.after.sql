-- After 20261226130000: only the part on its way is filled in; the sums, the state and the notes without such a refund are untouched.
do $$ begin
  if (select string_agg((number, refunded_cents, refund_pending_cents, applied_cents, status)::text, ' ' order by number) from public.credit_notes where company_id = 'ca514400-0000-4000-8000-000000000001')
     is distinct from '(CN-UPG-1,15000,12000,0,open) (CN-UPG-2,20000,0,0,closed) (CN-UPG-3,0,0,0,open)' then
    raise exception 'FAILED: UPG5144 %', (select string_agg((number, refunded_cents, refund_pending_cents, applied_cents, status)::text, ' ' order by number) from public.credit_notes where company_id = 'ca514400-0000-4000-8000-000000000001');
  end if;
  if (select count(*) from public.credit_notes where company_id = 'ca514400-0000-4000-8000-000000000001' and updated_at = '2026-12-02') <> 2 then
    raise exception 'FAILED: UPG5144 a note with nothing on its way was rewritten';
  end if;
end $$;
set session_replication_role = replica;
delete from public.audit_log where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.refunds where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.credit_notes where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.payments where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.invoices where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.change_orders where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.jobs where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.properties where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.customers where company_id = 'ca514400-0000-4000-8000-000000000001';
delete from public.companies where id = 'ca514400-0000-4000-8000-000000000001';
set session_replication_role = default;
\echo 'UPG5144 a refund on its way is filled in, the rest is untouched'
