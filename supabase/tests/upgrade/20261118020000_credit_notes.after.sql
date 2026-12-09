-- #3867 (С19.i): the old rows as they were (credited 0, the paid final paid); the old build's queued approval of the minus
-- passes now (the same door, the same arguments) — a credit note, and the paid final is not «opened»
do $$
declare r jsonb;
begin
  if (select (paid_cents, payment_status, credited_cents) from public.invoices where id = 'c8670000-0000-4000-8000-0000000000c5')
     is distinct from (100000::bigint, 'paid'::text, 0::bigint) then
    raise exception 'upgrade 20261118020000: the old paid final changed';
  end if;
  if exists (select 1 from public.refunds where credit_note_id is not null) then
    raise exception 'upgrade 20261118020000: an old refund got a credit note';
  end if;
  perform set_config('request.jwt.claim.sub', 'c8670000-0000-4000-8000-0000000000a1', true);
  r := public.change_order_approve('c8670000-0000-4000-8000-0000000000c6', 'manual', null, false, -20000, null);
  if r ->> 'status' <> 'approved' or (r ->> 'credit_cents')::bigint <> 20000 or (r ->> 'contract_total_cents')::bigint <> 80000 then
    raise exception 'upgrade 20261118020000: the old build''s queued minus: %', r;
  end if;
  if (select (paid_cents, payment_status, total_cents) from public.invoices where id = 'c8670000-0000-4000-8000-0000000000c5')
     is distinct from (100000::bigint, 'paid'::text, 100000::bigint) then
    raise exception 'upgrade 20261118020000: the paid final was opened';
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
-- cleanup: every row of the test company, children first, without triggers (as 20261118010000)
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8670000-0000-4000-8000-0000000000c1');
  end loop;
  delete from public.companies where id = 'c8670000-0000-4000-8000-0000000000c1';
  delete from public.users where id = 'c8670000-0000-4000-8000-0000000000a1';
  delete from auth.users where id = 'c8670000-0000-4000-8000-0000000000a1';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261118020000_credit_notes ok'
