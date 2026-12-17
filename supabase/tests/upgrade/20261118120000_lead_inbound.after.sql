-- After #4530: no old row changed (last_inbound_at stays empty until a new incoming event); the trigger is on.
do $$
begin
  if (select last_inbound_at from public.leads where id = 'cacc0000-0000-4000-8000-0000000045b2') is not null then
    raise exception 'UPG4530: the migration wrote last_inbound_at on an old lead';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 't61_lead_inbound' and tgrelid = 'public.activities'::regclass) then
    raise exception 'UPG4530: the trigger on activities is missing';
  end if;
end $$;
do $$
begin
  set local session_replication_role = replica;
  delete from public.contacts where company_id = 'cacc0000-0000-4000-8000-000000004530';
  delete from public.leads where company_id = 'cacc0000-0000-4000-8000-000000004530';
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004530';
  set local session_replication_role = origin;
end $$;
\echo 'UPG4530 old leads untouched, the trigger is on'
