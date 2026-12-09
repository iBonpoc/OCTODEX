-- #3866: the old letter passes the new checks as it is (kind, «estimate or invoice», the change order's own rule) and the
-- «one automatic copy» index still holds for it
do $$
begin
  if (select (kind, estimate_id is not null, invoice_id is null, change_order_id is null)::text from public.email_outbox
       where id = 'c8660000-0000-4000-8000-0000000000c4') <> '(signed_copy,t,t,t)' then
    raise exception 'upgrade 20261118010000: the old signed copy changed';
  end if;
  begin
    insert into public.email_outbox (company_id, estimate_id, kind, lang, status)
    values ('c8660000-0000-4000-8000-0000000000c1', 'c8660000-0000-4000-8000-0000000000c3', 'signed_copy', 'en', 'queued');
    raise exception 'upgrade 20261118010000: a second automatic copy was taken';
  exception when unique_violation then null;
  end;
end $$;
-- cleanup: every row of the test company, children first, without triggers (as 20261117730000)
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8660000-0000-4000-8000-0000000000c1');
  end loop;
  delete from public.companies where id = 'c8660000-0000-4000-8000-0000000000c1';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261118010000_change_order_new_invoice ok'
