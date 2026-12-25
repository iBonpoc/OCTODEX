-- After 20261226310000: only the word of the invoices no money came to; the sums, the void one, the dates and the journal are untouched.
do $$ begin
  if (select string_agg((number, status, total_cents, paid_cents, credited_cents, payment_status)::text, ' ' order by number) from public.invoices where company_id = 'ca531000-0000-4000-8000-000000000001')
     is distinct from '(UPG800-b1,sent,80000,50000,50000,unpaid) (UPG800-b2,sent,80000,60000,50000,partially_paid) (UPG800-b3,sent,50000,50000,50000,paid) (UPG800-b4,sent,80000,10000,0,partially_paid) (UPG800-b5,void,80000,50000,50000,partially_paid) (UPG800-b6,sent,80000,50000,50000,refunded)' then
    raise exception 'FAILED: UPG800 %', (select string_agg((number, status, total_cents, paid_cents, credited_cents, payment_status)::text, ' ' order by number) from public.invoices where company_id = 'ca531000-0000-4000-8000-000000000001');
  end if;
  if (select count(*) from public.invoices where company_id = 'ca531000-0000-4000-8000-000000000001' and updated_at = '2026-12-02' and row_version = 7) <> 6
     or exists (select 1 from public.audit_log where company_id = 'ca531000-0000-4000-8000-000000000001') then
    raise exception 'FAILED: UPG800 the date, the version or the journal moved';
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'public.invoices'::regclass and tgenabled <> 'O') then
    raise exception 'FAILED: UPG800 a trigger of invoices is left off';
  end if;
end $$;
set session_replication_role = replica;
delete from public.audit_log where company_id = 'ca531000-0000-4000-8000-000000000001';
delete from public.payments where company_id = 'ca531000-0000-4000-8000-000000000001';
delete from public.invoices where company_id = 'ca531000-0000-4000-8000-000000000001';
delete from public.customers where company_id = 'ca531000-0000-4000-8000-000000000001';
delete from public.companies where id = 'ca531000-0000-4000-8000-000000000001';
set session_replication_role = default;
\echo 'UPG800 an invoice made smaller by a credit alone is unpaid, the rest is untouched'
