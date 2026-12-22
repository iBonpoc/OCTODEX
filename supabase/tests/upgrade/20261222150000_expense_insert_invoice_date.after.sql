-- After 20261222150000: the draft's date is off and in the journal; the other rows are untouched. Clean up.
do $$ begin
  if (select sent_at is not null or row_version <> 2 from public.invoices where id = '07851000-0000-4000-8000-000000000001')
     or (select count(*) from public.audit_log where entity_type = 'invoices' and entity_id = '07851000-0000-4000-8000-000000000001'
          and before ->> 'sent_at' is not null and after ->> 'sent_at' is null and actor_type = 'system') <> 1 then
    raise exception 'UPG785: the draft keeps its date, or the change is not in the journal';
  end if;
  if (select count(*) from public.invoices where company_id = 'ca785000-0000-4000-8000-000000000001' and row_version = 1
        and ((id = '07851000-0000-4000-8000-000000000003' and sent_at = '2020-01-01'::timestamptz)
             or (id in ('07851000-0000-4000-8000-000000000002', '07851000-0000-4000-8000-000000000004') and sent_at is null))) <> 3 then
    raise exception 'UPG785: a sent invoice or a draft without a date was touched';
  end if;
end $$;
set session_replication_role = replica;  -- audit_log and status_events are append-only (their trigger)
delete from public.audit_log where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.status_events where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.invoices where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.customers where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.lead_sources where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.job_types where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.tags where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.company_numbering where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.company_plans where company_id = 'ca785000-0000-4000-8000-000000000001';
delete from public.companies where id = 'ca785000-0000-4000-8000-000000000001';
set session_replication_role = default;
\echo 'UPG785 a draft''s date is off and journaled, sent invoices are untouched'
