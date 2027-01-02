-- each copy is read once: a lead of the unknown request, the feed of the known one; again — nothing; what was there has not changed
do $$
declare v_co uuid := 'c8440000-0000-4000-8000-000000000001';
begin
  if (select count(*) from public.leads where company_id = v_co) <> 2
     or (select count(*) from public.leads where company_id = v_co and provider_ref = 'up-845' and contact_name = 'Old Q.' and status = 'new' and phone is null) <> 1
     or (select count(*) from public.activities where company_id = v_co and kind = 'marketplace' and direction = 'in' and body = 'By a known request') <> 1
     or (select contact_name || phone || status from public.leads where company_id = v_co and provider_ref = 'up-844') <> 'Was Here+13235558441new' then
    raise exception 'T844 upgrade: the kept messages: %', (select jsonb_agg(to_jsonb(l)) from public.leads l where company_id = v_co);
  end if;
  if app.lead_messages_replay(interval '14 days') <> 0 or (select count(*) from public.lead_messages where company_id = v_co) <> 2 then raise exception 'T844 upgrade: read twice'; end if;
end $$;
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8440000-0000-4000-8000-000000000001');
  end loop;
  delete from public.companies where id = 'c8440000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261226840000_lead_messages ok'
