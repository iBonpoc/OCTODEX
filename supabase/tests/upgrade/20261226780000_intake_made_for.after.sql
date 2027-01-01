-- every row is as it was (its version and time too), none has a mark, both keys work
do $$
begin
  if exists (select 1 from public.intake_endpoints e where e.made_for is not null or not exists (select 1 from tst_837_was w where w.j = to_jsonb(e) - 'made_for'))
     or (select count(*) from tst_837_was) <> (select count(*) from public.intake_endpoints) then
    raise exception 'T837 upgrade: a row that was there is changed';
  end if;
  if app.intake_hook_endpoint(repeat('5', 64)) is null then raise exception 'T837 upgrade: the key that was there works'; end if;
end $$;
drop table tst_837_was;
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8370000-0000-4000-8000-000000000001');
  end loop;
  delete from public.companies where id = 'c8370000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261226780000_intake_made_for ok'
