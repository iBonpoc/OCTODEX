-- С1, С2 (spec 34 §3е): each living lead of a service has its request, with its price; the changed key stays dead, the present one works; a replay counts nothing twice
do $$
declare v jsonb;
begin
  if (select string_agg(format('%s:%s:%s', right(r.lead_id::text, 2), r.provider_ref, coalesce(r.cost_cents::text, '-')), ' ' order by r.provider_ref) from public.lead_provider_requests r
       where r.company_id = 'c8360000-0000-4000-8000-000000000001') is distinct from 'b1:up-1:4550 b2:up-2:-' then
    raise exception 'T836 upgrade: the requests of the leads that were there';
  end if;
  if app.intake_hook_endpoint(repeat('7', 64)) is not null or app.intake_hook_endpoint(repeat('8', 64)) is null then
    raise exception 'T836 upgrade: a key changed before stays dead, the present one works';
  end if;
  v := public.intake_submit('webhook', repeat('8', 64), 'e:replay', repeat('a', 64), null, '{"phone":"+13235558361","provider":"thumbtack","provider_ref":"up-1","cost_cents":"4550"}', '{}');
  if v ->> 'status' <> 'merged' or (select cost_cents from public.lead_costs where lead_id = 'c8360000-0000-4000-8000-0000000000b1') <> 4550 then
    raise exception 'T836 upgrade: a replay of an old lead: %', v;
  end if;
end $$;
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8360000-0000-4000-8000-000000000001');
  end loop;
  delete from public.companies where id = 'c8360000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261226720000_intake_signals_requests ok'
