-- nothing that was there has changed; the function of today (no details) works on; the same request by the new function fills its details
do $$
declare v jsonb; l public.leads;
begin
  select * into l from public.leads where company_id = 'c8380000-0000-4000-8000-000000000001';
  if l.phone_is_relay or l.geo_status is not null or (select lead_id is not null or created_by is not null from public.files where id = 'c8380000-0000-4000-8000-0000000000f1') then
    raise exception 'T838 upgrade: a row that was there has changed';
  end if;
  v := public.intake_submit('webhook', repeat('8', 63) || '3', 'e:old', repeat('b', 64), null, '{"name":"Old Function","phone":"+13235558382","provider":"thumbtack","provider_ref":"up-839"}', '{}');
  if v ->> 'status' <> 'accepted' or v ? 'details' or exists (select 1 from public.lead_request_details where company_id = l.company_id) then
    raise exception 'T838 upgrade: the function of today: %', v;
  end if;
  v := public.intake_submit('webhook', repeat('8', 63) || '3', 'e:tt:up-838', repeat('c', 64), null, '{"name":"Was Here","phone":"+13235558381","provider":"thumbtack","provider_ref":"up-838"}', '{"details":{"answers":[{"q":"Q","a":"A"}]}}');
  if v ->> 'status' <> 'merged' or (select lead_id from public.lead_request_details where company_id = l.company_id and provider_ref = 'up-838') is distinct from l.id then
    raise exception 'T838 upgrade: the same request again: %', v;
  end if;
  update public.files set upload_status = 'uploaded' where id = 'c8380000-0000-4000-8000-0000000000f1';
end $$;
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8380000-0000-4000-8000-000000000001');
  end loop;
  delete from public.companies where id = 'c8380000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261226800000_lead_request_data ok'
