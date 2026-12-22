-- After: the line written before is as it was; a new mark leaves a line without the reason, the client keeps it. Clean up.
insert into public.customers (id, company_id, display_name, status, do_not_service_reason) values
  ('cacc0000-0000-4000-8000-0000221100c2', 'cacc0000-0000-4000-8000-000022110000', 'UPGDNS New', 'do_not_service', 'new reason');
do $$
begin
  if (select count(*) from public.activities where subject_id = 'cacc0000-0000-4000-8000-0000221100c1'
        and meta ->> 'action' = 'do_not_service_set' and meta ->> 'reason' = 'old reason') <> 1 then
    raise exception 'UPGDNS: a line written before was changed';
  end if;
  if (select count(*) from public.activities where subject_id = 'cacc0000-0000-4000-8000-0000221100c2'
        and meta ->> 'action' = 'do_not_service_set' and not meta ? 'reason') <> 1 then
    raise exception 'UPGDNS: the new line is missing or still carries the reason';
  end if;
  if (select do_not_service_reason from public.customers where id = 'cacc0000-0000-4000-8000-0000221100c2') is distinct from 'new reason' then
    raise exception 'UPGDNS: the client lost its reason';
  end if;
end $$;
-- clean up past the triggers
do $$
begin
  set local session_replication_role = replica;
  delete from public.activities where company_id = 'cacc0000-0000-4000-8000-000022110000';
  delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000022110000';
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000022110000';
  set local session_replication_role = origin;
end $$;
\echo 'UPGDNS the journal line has no reason, the old lines are untouched'
