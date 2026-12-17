-- After #4529: the migration changes no old data (the old «new» leads with an estimate are #4551's fill); the trigger is on.
do $$
begin
  if (select status from public.leads where id = 'cacc0000-0000-4000-8000-0000000045b1') <> 'new' then
    raise exception 'UPG4529: the migration moved an old lead (the fill is #4551)';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 't60_lead_work_started' and tgrelid = 'public.estimates'::regclass) then
    raise exception 'UPG4529: the trigger on estimates is missing';
  end if;
end $$;
do $$
begin
  set local session_replication_role = replica;
  delete from public.estimates where company_id = 'cacc0000-0000-4000-8000-000000004529';
  delete from public.contacts where company_id = 'cacc0000-0000-4000-8000-000000004529';
  delete from public.leads where company_id = 'cacc0000-0000-4000-8000-000000004529';
  delete from public.properties where company_id = 'cacc0000-0000-4000-8000-000000004529';
  delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000000004529';
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004529';
  set local session_replication_role = origin;
end $$;
\echo 'UPG4529 old leads untouched, the trigger is on'
