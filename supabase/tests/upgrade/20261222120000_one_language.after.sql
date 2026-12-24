-- After #5062: the old rows are not touched and read as before; then clean up (children first).
do $$ begin
  if exists (select 1 from public.contacts where language_source is not null or language_source_at is not null)
     or (select array_agg(preferred_language order by id) from public.contacts where company_id = 'ca506200-0000-4000-8000-000000000001') is distinct from array[null, 'ru'] then
    raise exception 'UPG5062: an old person was changed';
  end if;
  if app.estimate_doc_language('e5062000-0000-4000-8000-000000000001') <> 'es' then raise exception 'UPG5062: an old estimate changed its language'; end if;
end $$;
set session_replication_role = replica;  -- status_events is append-only (its trigger)
delete from public.status_events where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.activities where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.estimates where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.contacts where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.leads where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.properties where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.customers where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.lead_sources where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from app.company_numbering where company_id = 'ca506200-0000-4000-8000-000000000001';
delete from public.companies where id = 'ca506200-0000-4000-8000-000000000001';
set session_replication_role = default;
\echo 'UPG5062 the old rows keep their language'
